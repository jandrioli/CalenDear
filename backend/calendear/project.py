"""A calendar project in a storage location (local folder or WebDAV).

Layout of the project folder::

    calendear.json            manifest (schema version, photos, design state, revision)
    Photos/01 January/ …      one candidate folder per month, valid even when empty
    Photos/No month/          photos without a month
    Export/                   finished PDFs
    .calendear/lock.json      editing lock
    .calendear/journal.jsonl  journal for file moves

The original photos are preserved byte for byte. Moving only changes the path, copies are only made
explicitly. Previews live in the local cache, not in the project folder.
"""

from __future__ import annotations

import hashlib
import io
import json
import os
import posixpath
import threading
from dataclasses import dataclass, field

from pydantic import ValidationError

from . import detail
from . import faces as facedet
from .lock import ProjectLock
from .media import HEIF, date_from_name, inspect, is_photo, make_thumbnail, month_from_folder, sha256_stream, to_rgb
from .i18n import _t
from .schema import (EXPORT_DIR, MANIFEST, META_DIR, MONTHS, NO_MONTH_DIR, PHOTO_DIR, SCHEMA_VERSION,
                     Asset, Format, Manifest, folders, month_dir, now_iso)
from .storage import AlreadyExists, Conflict, NotFound, Storage

JOURNAL = f"{META_DIR}/journal.jsonl"
THUMB_SIZES = (360, 1600)          # previews in the photo overview and in the editor


class ProjectError(Exception):
    pass


class ProjectExists(ProjectError):
    """There already is a project in the folder (for example when someone joins a shared calendar)."""


class RevisionConflict(ProjectError):
    def __init__(self, current: int) -> None:
        super().__init__(_t("The project was changed in the meantime (revision {revision}).", revision=current))
        self.current = current


@dataclass
class ScanReport:
    added: list[str] = field(default_factory=list)
    moved: list[str] = field(default_factory=list)
    changed: list[str] = field(default_factory=list)
    missing: list[str] = field(default_factory=list)
    reassigned: list[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        return {k: v for k, v in self.__dict__.items()}


def folder_month(path: str) -> int | None:
    """Month of a photo from the first subfolder under ``Photos/``."""
    parts = path.split("/")
    if len(parts) < 3 or parts[0] != PHOTO_DIR:
        return None
    if parts[1] == NO_MONTH_DIR:
        return None
    return month_from_folder(parts[1])


def unique_name(storage: Storage, folder: str, name: str, taken: set[str] = frozenset()) -> str:
    """``photo.jpg`` → ``photo (2).jpg`` if the name is already taken in the folder. Never overwrite.
    ``taken``: paths the project still refers to, even if the file is gone."""
    base, ext = os.path.splitext(name)
    candidate, n = f"{folder}/{name}", 2
    while candidate in taken or storage.exists(candidate):
        candidate, n = f"{folder}/{base} ({n}){ext}", n + 1
    return candidate


def separate_copy(p: "Project", known: dict | None) -> None:
    """A copied project folder still carries the original's ID, and would replace it in the list and
    share its cache and drafts. If the original is still there, the copy gets its own ID."""
    if not known or p.storage.kind != "local" or known["storage"].get("kind") != "local":
        return
    old = os.path.join(known["storage"]["location"], MANIFEST)
    new = os.path.join(p.storage.root, MANIFEST)
    if not os.path.isfile(old) or os.path.samefile(old, new):      # moved, or the same folder
        return
    man, etag = p.load()
    try:
        with open(old, encoding="utf-8") as fh:
            if json.load(fh).get("id") != man.id:
                return
    except (OSError, ValueError):
        return
    man.id = Manifest.model_fields["id"].default_factory()
    p.storage.replace(MANIFEST, man.model_dump_json(indent=2).encode(), if_match=etag)


def _display(location: str) -> str:
    """Path for display: home folder as ``~`` (shorter and without the user name)."""
    home = os.path.expanduser("~")
    if home not in ("", "/") and (location == home or location.startswith(home + os.sep)):
        return "~" + location[len(home):]
    return location


class Project:
    def __init__(self, storage: Storage, cache_dir: str) -> None:
        self.storage = storage
        self.lock = ProjectLock(storage)
        self.cache_dir = cache_dir

    # -- Creating and opening ----------------------------------------------------------------
    @classmethod
    def create(cls, storage: Storage, cache_dir: str, *, title: str, calendar_year: int, source_year: int,
               format: dict | None = None, language: str = "en") -> "Project":
        if storage.exists(MANIFEST):
            raise ProjectExists(_t("This folder already contains a CalenDear project."))
        for m in [*range(12), None]:
            storage.makedirs(month_dir(m))
        storage.makedirs(EXPORT_DIR)
        storage.makedirs(META_DIR)
        man = Manifest(title=title, language=language, calendarYear=calendar_year, sourceYear=source_year, **({"format": format} if format else {}))
        storage.create_exclusive(MANIFEST, man.model_dump_json(indent=2).encode())
        return cls(storage, cache_dir)

    @classmethod
    def open(cls, storage: Storage, cache_dir: str) -> "Project":
        if not storage.exists(MANIFEST):
            raise ProjectError(_t("There is no CalenDear project here (calendear.json is missing)."))
        p = cls(storage, cache_dir)
        p.load()
        return p

    def load(self) -> tuple[Manifest, str]:
        data, etag = self.storage.read(MANIFEST)
        try:
            raw = json.loads(data)
        except ValueError as e:
            raise ProjectError(_t("calendear.json is damaged: {error}", error=e)) from e
        if raw.get("schemaVersion", 0) > SCHEMA_VERSION:
            raise ProjectError(_t("The project was created with a newer version of CalenDear."))
        try:
            return Manifest.model_validate(raw), etag
        except ValidationError as e:
            raise ProjectError(_t("calendear.json is invalid: {error}", error=e)) from e

    def stamp(self) -> str | None:
        """Short version stamp of calendear.json without reading the file: viewers reload when it changes."""
        try:
            return self.storage.version(MANIFEST)
        except Exception:                      # unknown: then without live view
            return None

    # -- Saving (only under the lock, with revision check) -----------------------------------
    def save(self, man: Manifest, *, session: str | None, expected_revision: int | None, etag: str | None = None) -> Manifest:
        """Writes the manifest atomically. Protection against outdated writers on two levels:
        revision (from the editor's point of view) and ETag (file unchanged since reading)."""
        self.lock.check(session)
        current, current_etag = self.load()
        if expected_revision is not None and current.revision != expected_revision:
            raise RevisionConflict(current.revision)
        man.revision = current.revision + 1
        man.updated = now_iso()
        try:
            self.storage.replace(MANIFEST, man.model_dump_json(indent=2).encode(), if_match=etag or current_etag)
        except Conflict as e:
            raise RevisionConflict(self.load()[0].revision) from e
        return man

    def update(self, session: str | None, fn) -> Manifest:
        """Reads, changes with ``fn(manifest)`` and saves – for changes made by the service itself."""
        man, etag = self.load()
        fn(man)
        return self.save(man, session=session, expected_revision=man.revision, etag=etag)

    # -- Scanning photos -------------------------------------------------------------------
    def scan(self, session: str | None) -> ScanReport:
        """Reconciles the manifest with the files. New files are added, moved ones recognized by their
        checksum, missing and changed ones reported – no selection gets lost."""
        report = ScanReport()

        def apply(man: Manifest) -> None:
            by_path = {a.path: a for a in man.assets}
            seen: set[str] = set()
            fresh: list[tuple[str, int, int]] = []
            for e in self.storage.walk(PHOTO_DIR):
                if e.is_dir or not is_photo(e.path):
                    continue
                seen.add(e.path)
                a = by_path.get(e.path)
                if a and a.size == e.size and a.mtimeNs == e.mtime_ns:
                    if a.status != "ok":
                        a.status = "ok"
                    self._sync_month(a, report)
                    continue
                fresh.append((e.path, e.size, e.mtime_ns))
            vanished = [a for a in man.assets if a.path not in seen]
            hashed = [(path, size, mtime, self._hash(path)) for path, size, mtime in fresh]
            # An asset whose path now holds other content may have been moved away: its content decides
            replaced = [by_path[path] for path, _, _, digest in hashed if path in by_path and by_path[path].contentHash != digest]
            moved: set[str] = set()
            rest = []
            for path, size, mtime, digest in hashed:
                a = by_path.get(path)
                if a and a.contentHash == digest:
                    a.size, a.mtimeNs = size, mtime
                    self._sync_month(a, report)
                    continue
                twin = next((v for v in vanished + replaced if v.contentHash == digest and v.id not in moved), None)
                if twin:                                         # moved outside the app
                    moved.add(twin.id)
                    twin.path, twin.size, twin.mtimeNs, twin.status = path, size, mtime, "ok"
                    report.moved.append(twin.id)
                    self._sync_month(twin, report)
                    continue
                rest.append((path, size, mtime, digest))
            vanished = [a for a in vanished if a.id not in moved]
            for path, size, mtime, digest in rest:
                a = by_path.get(path)
                if a and a.id not in moved:                      # same path, edited content
                    a.contentHash = digest
                    a.status = "changed"
                    report.changed.append(a.id)
                    for k, v in self._meta(path).items():
                        setattr(a, k, v)
                    a.size, a.mtimeNs = size, mtime
                    self._sync_month(a, report)
                    continue
                meta = self._meta(path)
                asset = Asset(path=path, contentHash=digest, size=size, mtimeNs=mtime, month=folder_month(path), **meta)
                man.assets.append(asset)
                report.added.append(asset.id)
            for v in vanished:
                if v.status != "missing":
                    v.status = "missing"
                    report.missing.append(v.id)

        self.update(session, apply)
        return report

    def _sync_month(self, a: Asset, report: ScanReport) -> None:
        m = folder_month(a.path)
        if m != a.month:
            a.month = m
            report.reassigned.append(a.id)

    def _hash(self, path: str) -> str:
        with self.storage.open_read(path) as fh:
            return sha256_stream(fh)

    def _meta(self, path: str) -> dict:
        with self.storage.open_read(path) as fh:
            info = inspect(fh)
        d = info.get("captureDate")
        guess = int(d[5:7]) - 1 if d else None
        if guess is None:
            nd = date_from_name(posixpath.basename(path))
            guess = nd.month - 1 if nd else None
        info["suggestedMonth"] = guess
        return info

    # -- Uploading, moving, copying --------------------------------------------------------
    def add_file(self, session: str | None, name: str, data: bytes, month: int | None) -> tuple[Asset, bool]:
        """Stores an uploaded photo in the month's folder without overwriting anything.
        If the same photo (same checksum) is already in the project, no second file is created; a
        sorted-out one is taken back in. Returns: (asset, already existed)."""
        self.lock.check(session)
        if not is_photo(name):
            raise ProjectError(_t("{name}: not a supported image format (JPEG, PNG, WebP, TIFF, GIF).", name=name) +
                               ("" if HEIF or not name.lower().endswith((".heic", ".heif")) else " " + _t("For HEIC, install the extension: pip install 'calendear[heic]'")))
        digest = hashlib.sha256(data).hexdigest()
        man, _ = self.load()
        same = [a for a in man.assets if a.contentHash == digest]
        twin = next((a for a in same if a.status != "missing" and self.storage.exists(a.path)), None)
        if twin:
            if twin.excluded:
                def include(m: Manifest) -> None:
                    a = m.asset(twin.id)
                    if a:
                        a.excluded = False
                man = self.update(session, include)
            return man.asset(twin.id) or twin, True  # type: ignore[return-value]
        # no leading dot: hidden files are skipped by the folder scan and would count as missing
        safe = posixpath.basename(name.replace("\\", "/")).strip().lstrip(".") or "photo.jpg"
        folder = month_dir(month)
        taken = {a.path for a in man.assets if a.contentHash != digest}
        while True:
            target = unique_name(self.storage, folder, safe, taken)
            try:
                self.storage.create_exclusive(target, data)
                break
            except AlreadyExists:                               # created at the same time: next name
                continue
        st = self.storage.stat(target)
        holder: dict = {}

        lost = next((a for a in same if a.path == target or not self.storage.exists(a.path)), None)

        def apply(man: Manifest) -> None:
            a = man.asset(lost.id) if lost else None
            if a:                                    # its file had gone: caption and placement stay with the photo
                a.path, a.size, a.mtimeNs, a.month, a.status, a.excluded = target, st.size, st.mtime_ns, month, "ok", False
                holder["a"] = a
                return
            a = Asset(path=target, contentHash=self._hash(target), size=st.size, mtimeNs=st.mtime_ns, month=month, **self._meta(target))
            man.assets.append(a)
            holder["a"] = a

        self.update(session, apply)
        return holder["a"], False

    def _journal(self, entry: dict) -> None:
        line = json.dumps({**entry, "time": now_iso()}, ensure_ascii=False) + "\n"
        try:
            data, etag = self.storage.read(JOURNAL)
        except NotFound:
            data, etag = b"", None
        if etag is None:
            try:
                self.storage.create_exclusive(JOURNAL, line.encode())
                return
            except AlreadyExists:
                data, etag = self.storage.read(JOURNAL)
        self.storage.replace(JOURNAL, data + line.encode(), if_match=etag)

    def move_to_month(self, session: str | None, asset_id: str, month: int | None) -> Asset:
        """Assigns a photo to another month by moving the file into that month's folder.
        Sequence with journal: planned → moved → manifest updated → done.
        If something aborts in between, ``recover`` restores the state the next time the project is opened."""
        self.lock.check(session)
        man, _ = self.load()
        a = man.asset(asset_id)
        if not a:
            raise ProjectError(_t("Photo not found."))
        if a.month == month and posixpath.dirname(a.path) == month_dir(month):
            return a
        src = a.path
        if not self.storage.exists(src):                # deleted or moved outside the app: don't record anything
            raise NotFound(src)
        dst = unique_name(self.storage, month_dir(month), posixpath.basename(src), {x.path for x in man.assets if x.id != a.id})
        op = {"op": "move", "id": asset_id, "src": src, "dst": dst, "month": month}
        self._journal({**op, "state": "planned"})
        self.storage.move(src, dst)
        self._journal({**op, "state": "moved"})
        self._apply_move(session, asset_id, dst, month)
        self._journal({**op, "state": "done"})
        return self.load()[0].asset(asset_id)  # type: ignore[return-value]

    def _apply_move(self, session: str | None, asset_id: str, dst: str, month: int | None) -> None:
        def apply(man: Manifest) -> None:
            a = man.asset(asset_id)
            if a:
                st = self.storage.stat(dst)
                a.path, a.month, a.size, a.mtimeNs, a.status = dst, month, st.size, st.mtime_ns, "ok"
        self.update(session, apply)

    def copy_to_month(self, session: str | None, asset_id: str, month: int | None) -> Asset:
        """Explicit copy for another month: its own file, its own asset ID."""
        self.lock.check(session)
        man, _ = self.load()
        a = man.asset(asset_id)
        if not a:
            raise ProjectError(_t("Photo not found."))
        dst = unique_name(self.storage, month_dir(month), posixpath.basename(a.path), {x.path for x in man.assets})
        self.storage.copy(a.path, dst)
        st = self.storage.stat(dst)
        holder: dict = {}

        def apply(m: Manifest) -> None:
            c = Asset(**{**a.model_dump(), "id": Asset.model_fields["id"].default_factory(), "path": dst, "month": month,
                         "size": st.size, "mtimeNs": st.mtime_ns, "copyOf": a.id, "added": now_iso()})
            m.assets.append(c)
            holder["c"] = c

        self.update(session, apply)
        return holder["c"]

    def recover(self, session: str | None) -> list[str]:
        """Finish interrupted moves or mark them as aborted."""
        try:
            data, _ = self.storage.read(JOURNAL)
        except NotFound:
            return []
        ops: dict[tuple, dict] = {}
        for line in data.decode().splitlines():
            try:
                e = json.loads(line)
            except ValueError:
                continue
            ops[(e.get("id"), e.get("src"), e.get("dst"))] = e
        notes = []
        for e in ops.values():
            if e.get("state") == "done" or e.get("op") != "move":
                continue
            src_ok, dst_ok = self.storage.exists(e["src"]), self.storage.exists(e["dst"])
            if dst_ok and not src_ok:
                self._apply_move(session, e["id"], e["dst"], e["month"])
                self._journal({**{k: e[k] for k in ("op", "id", "src", "dst", "month")}, "state": "done", "recovered": True})
                notes.append(_t("Move completed: {src} → {dst}", src=e["src"], dst=e["dst"]))
            elif src_ok and not dst_ok:
                self._journal({**{k: e[k] for k in ("op", "id", "src", "dst", "month")}, "state": "done", "aborted": True})
                notes.append(_t("Move not carried out, the file is still in {src}", src=e["src"]))
            else:                                       # both or neither present: report once, then finish
                self._journal({**{k: e[k] for k in ("op", "id", "src", "dst", "month")}, "state": "done", "unclear": True})
                notes.append(_t("Unclear state, please check: {src} / {dst}", src=e["src"], dst=e["dst"]))
        return notes

    # -- Design state and export -----------------------------------------------------------
    def save_state(self, session: str | None, editor: dict, *, calendar_year: int | None = None,
                   format: dict | None = None, assets: dict[str, dict] | None = None, printer: str | None = None) -> Manifest:
        """Saves the editor's design state together with captions, favorites and the
        sorting out of photos in one step (one revision)."""
        allowed = {"caption": str, "favorite": bool, "rating": int, "excluded": bool}

        def apply(man: Manifest) -> None:
            man.editor = editor
            if printer is not None:
                man.printerProfileId = printer or None
            if calendar_year:
                man.calendarYear = calendar_year
            if format:
                try:
                    man.format = Format.model_validate({**man.format.model_dump(), **{k: v for k, v in format.items() if k in Format.model_fields}})
                except ValidationError as e:
                    raise ProjectError(_t("Invalid format: {error}", error=e)) from e
            for aid, meta in (assets or {}).items():
                a = man.asset(aid)
                if not a:
                    continue
                for k, v in meta.items():
                    if k in allowed and isinstance(v, allowed[k]):
                        setattr(a, k, v)

        return self.update(session, apply)

    def save_export(self, session: str | None, name: str, data: bytes) -> str:
        """Stores a PDF in ``Export/``. A draft with the same name is replaced (atomically)."""
        self.lock.check(session)
        safe = posixpath.basename(name.replace("\\", "/")).strip()
        if not safe.lower().endswith(".pdf") or safe.startswith("."):
            raise ProjectError(_t("Export: PDF files only."))
        path = f"{EXPORT_DIR}/{safe}"
        self.storage.makedirs(EXPORT_DIR)
        self.storage.replace(path, data, if_match=None)
        return path

    # -- Previews --------------------------------------------------------------------------
    def thumbnail(self, asset: Asset, size: int) -> str:
        """Path to the preview in the local cache; created when needed. The key is the checksum."""
        size = max(64, min(2400, size))
        cached = lambda s: os.path.join(self.cache_dir, "thumbs", asset.contentHash[:2], f"{asset.contentHash}_{s}.v2.jpg")  # noqa: E731 (v2: with color profile)
        path = cached(size)
        if not os.path.exists(path):
            os.makedirs(os.path.dirname(path), exist_ok=True)
            # Read the original only once and create the app's usual sizes right away
            # (important with WebDAV, where every read is a download)
            with self.storage.open_read(asset.path) as fh:
                original = fh.read()
            for s in sorted({size, *THUMB_SIZES}):
                target = cached(s)
                if s != size and os.path.exists(target):
                    continue
                data = make_thumbnail(io.BytesIO(original), s)
                tmp = f"{target}.{os.getpid()}.{threading.get_ident()}.tmp"   # concurrent requests for the same preview
                with open(tmp, "wb") as out:
                    out.write(data)
                os.replace(tmp, target)
        return path

    # -- Detail editing (backlight, noise) ---------------------------------------------------
    def _cache_file(self, kind: str, asset: Asset, name: str) -> str:
        return os.path.join(self.cache_dir, kind, asset.contentHash[:2], name)

    @staticmethod
    def _save_image(im, path: str, quality: int) -> None:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        icc = im.info.get("icc_profile")
        tmp = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
        im.save(tmp, "JPEG", quality=quality, subsampling=0 if quality >= 92 else 2, **({"icc_profile": icc} if icc else {}))
        os.replace(tmp, path)

    def detail_thumbnail(self, asset: Asset, size: int, fx: dict) -> str:
        """Preview with detail editing (cached by checksum, size and setting)."""
        from PIL import Image
        size = max(64, min(2400, size))
        path = self._cache_file("detail", asset, f"{asset.contentHash}_{size}_{detail.fx_key(fx)}_{detail.VERSION}.jpg")
        if not os.path.exists(path):
            if size < detail.PROXY:                      # small preview from the edited large one: looks the same
                with Image.open(self.detail_thumbnail(asset, detail.PROXY, fx)) as big:
                    big.load()
                    icc = big.info.get("icc_profile")
                    big.thumbnail((size, size), Image.Resampling.LANCZOS)
                    if icc:
                        big.info["icc_profile"] = icc
                    self._save_image(big, path, 90)
            else:
                with Image.open(self.thumbnail(asset, size)) as im:
                    im.load()
                    self._save_image(detail.apply(im, fx), path, 90)
        return path

    def detail_original(self, asset: Asset, fx: dict) -> str:
        """Original in full size with detail editing, as JPEG with the photo's color profile."""
        from PIL import Image, ImageOps
        path = self._cache_file("detail", asset, f"{asset.contentHash}_full_{detail.fx_key(fx)}_{detail.VERSION}.jpg")
        with self._heavy:                      # one full-size edit at a time; others then find it cached
            if os.path.exists(path):
                return path
            with self.storage.open_read(asset.path) as fh:
                data = fh.read()
            with Image.open(io.BytesIO(data)) as im:
                icc = im.info.get("icc_profile")
                im, icc = to_rgb(ImageOps.exif_transpose(im), icc)
                if icc:
                    im.info["icc_profile"] = icc
                self._save_image(detail.apply(im, fx), path, 95)
        return path

    _masters: dict = {}                                  # recently used print versions in memory (for the magnifier)
    _masters_lock = threading.Lock()
    _heavy = threading.RLock()                           # full-size images need gigabytes while being edited

    def master(self, asset: Asset, fx: dict | None):
        """Photo in full size as it goes to print (upright, with detail editing, color profile kept).
        The last two stay in memory: the magnifier requests many crops of the same photo in a row."""
        key = (self.cache_dir, asset.contentHash, detail.fx_key(fx), detail.VERSION)
        with self._heavy:                               # parallel requests for one photo compute it once
            return self._master(key, asset, fx)

    def _master(self, key: tuple, asset: Asset, fx: dict | None):
        from PIL import Image, ImageOps
        with self._masters_lock:
            if key in self._masters:
                self._masters[key] = self._masters.pop(key)         # most recently used to the back
                return self._masters[key]
        if fx:
            with Image.open(self.detail_original(asset, fx)) as im:
                im.load()
                out = im.convert("RGB")
                icc = im.info.get("icc_profile")
        else:
            with self.storage.open_read(asset.path) as fh:
                data = fh.read()
            with Image.open(io.BytesIO(data)) as im:
                out, icc = to_rgb(ImageOps.exif_transpose(im), im.info.get("icc_profile"))
        out.info.pop("icc_profile", None)
        if icc:
            out.info["icc_profile"] = icc
        with self._masters_lock:
            self._masters[key] = out
            while len(self._masters) > 2:
                self._masters.pop(next(iter(self._masters)))
        return out

    def quality(self, asset: Asset) -> dict:
        """Measure noise and backlight, with a suggested strength (cached)."""
        from PIL import Image, ImageOps
        path = self._cache_file("quality", asset, f"{asset.contentHash}_{detail.VERSION}.json")
        if os.path.exists(path):
            with open(path, encoding="utf-8") as fh:
                return json.load(fh)
        with self.storage.open_read(asset.path) as fh:
            data = fh.read()
        with Image.open(io.BytesIO(data)) as full, Image.open(self.thumbnail(asset, 1600)) as proxy:
            full = ImageOps.exif_transpose(full)
            try:
                faces = self.faces(asset)
            except Exception:                            # measure without faces
                faces = []
            found = detail.analyze(full, proxy, faces)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(found, fh)
        os.replace(tmp, path)
        return found

    def faces(self, asset: Asset) -> list[dict]:
        """Faces in the photo (fractions of the photo), cached by checksum and detector version."""
        path = os.path.join(self.cache_dir, "faces", asset.contentHash[:2], f"{asset.contentHash}_{facedet.VERSION}.json")
        if os.path.exists(path):
            with open(path, encoding="utf-8") as fh:
                return json.load(fh)
        with open(self.thumbnail(asset, facedet.SIZE), "rb") as fh:
            found = facedet.detect(fh.read())
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(found, fh)
        os.replace(tmp, path)
        return found

    def face_features(self, asset: Asset, data_dir: str) -> list[dict]:
        """Faces with features for recognition, only in the local cache (never in the project folder)."""
        path = os.path.join(self.cache_dir, "people", asset.contentHash[:2],
                            f"{asset.contentHash}_{facedet.VERSION}_{facedet.REC_VERSION}.json")
        if os.path.exists(path):
            with open(path, encoding="utf-8") as fh:
                return json.load(fh)
        with open(self.thumbnail(asset, facedet.SIZE), "rb") as fh:
            found = facedet.embed(fh.read(), data_dir)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(found, fh)
        os.replace(tmp, path)
        return found

    # -- Overview --------------------------------------------------------------------------
    def summary(self) -> dict:
        man, _ = self.load()
        per_month = [0] * 12
        for a in man.assets:
            if a.month is not None and a.status != "missing" and not a.excluded:
                per_month[a.month] += 1
        lock, _ = self.lock.read()
        return {
            "id": man.id, "title": man.title, "calendarYear": man.calendarYear, "sourceYear": man.sourceYear,
            "format": man.format.model_dump(), "revision": man.revision, "storage": {"kind": self.storage.kind, "location": self.storage.describe(),
                        "display": self.storage.display() if hasattr(self.storage, "display") else _display(self.storage.describe()),
                        "folders": folders()},
            "photos": sum(not a.excluded for a in man.assets), "perMonth": dict(zip(MONTHS, per_month)),
            "language": man.language,
            "missing": sum(a.status == "missing" and not a.excluded for a in man.assets),
            "lock": lock.public() if lock else None,
        }
