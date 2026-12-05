"""HTTP-Schnittstelle für den Editor im Browser.

Schreibende Aufrufe brauchen die Kopfzeile ``X-Lichtjahr-Session`` mit der Sitzung, die die
Bearbeitungssperre hält. Das Manifest wird mit ``If-Match: <Revision>`` gespeichert; passt die Revision
nicht, antwortet der Dienst mit 409 und dem aktuellen Stand, statt Änderungen zu überschreiben.
"""

from __future__ import annotations

import getpass
import hashlib
import io
import json
import mimetypes
import os
import re
import secrets
import threading
from typing import Any
from urllib.parse import quote
from uuid import UUID

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageCms
from pydantic import BaseModel, Field, ValidationError
from starlette.concurrency import run_in_threadpool

from . import __version__
from . import detail, immich
from . import faces as facedet
from . import fonts as fontlib
from .config import Credentials, Registry, Settings
from .i18n import _t, pick, set_lang
from .lock import Handover, Locked, LockError, LockLost, new_session
from .media import BROWSER_EXT, browser_copy
from .printing import (STANDARDS, PrinterRegistry, PrintError, apply_adjust, compose_lut, make_print_pdf, parse_adjust,
                       print_tune, proof_colors, proof_image, rich_black, sharpen_for_print)
from .project import Project, ProjectError, ProjectExists, RevisionConflict
from .schema import EXPORT_DIR, Manifest
from .storage import LocalStorage, NotFound, StorageError
from .storage.webdav import ServerLocked, WebDavStorage


LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


class StorageRequest(BaseModel):
    """Lokaler Ordner (``path``) oder WebDAV-Ordner (``url`` mit Benutzername und App-Passwort)."""
    path: str | None = None
    url: str | None = None
    username: str | None = None
    password: str | None = None


class CreateProject(StorageRequest):
    title: str | None = None
    language: str | None = None                       # Ordnernamen; Standard: Sprache der Anfrage
    calendarYear: int
    sourceYear: int | None = None
    format: dict[str, Any] | None = None


class OpenProject(StorageRequest):
    pass


class LockRequest(BaseModel):
    holder: str | None = None


class HandoverAnswer(BaseModel):
    status: str = Field(pattern="^(later|declined)$")
    minutes: int | None = Field(default=None, ge=1, le=60)


class ImmichConnection(BaseModel):
    origin: str = Field(max_length=1024)
    key: str = Field(default="", max_length=1024)


class MoveRequest(BaseModel):
    month: int | None = Field(ge=0, le=11)


class ProofColors(BaseModel):
    colors: dict[str, list[float]]
    paper: bool = True


class FacesRequest(BaseModel):
    ids: list[str] = Field(default_factory=list, max_length=500)


class SaveRequest(BaseModel):
    editor: dict[str, Any]
    calendarYear: int | None = None
    format: dict[str, Any] | None = None
    assets: dict[str, dict[str, Any]] | None = None   # Asset-ID → caption, favorite, rating, excluded
    printerProfileId: str | None = None


def create_app(settings: Settings | None = None, static_dir: str | None = None) -> FastAPI:
    settings = settings or Settings.default()
    registry = Registry(settings)
    credentials = Credentials(settings)
    printers = PrinterRegistry(settings.data_dir)
    app = FastAPI(title="Lichtjahr", version=__version__, docs_url="/api/docs", openapi_url="/api/openapi.json")
    projects: dict[str, Project] = {}

    # -- Zugriffsschutz -------------------------------------------------------------------
    @app.middleware("http")
    async def require_token(request: Request, call_next):
        set_lang(pick(request.headers.get("accept-language")))
        # Ohne Schlüssel läuft der Dienst nur lokal. Fremde Hostnamen abweisen, damit keine Webseite
        # per DNS-Rebinding als „localhost“ auf die Fotos zugreifen kann.
        if not settings.token:
            host = request.headers.get("host", "").rsplit(":", 1)[0].strip("[]").lower()
            if host not in LOCAL_HOSTS:
                return JSONResponse({"detail": _t("Unbekannter Hostname. Bitte über http://localhost aufrufen.")}, status_code=403)
        # Schreibende Anfragen nur von der eigenen Seite: Eine fremde Webseite im selben Browser soll nichts ändern
        # können (der Browser schickt Sec-Fetch-Site bzw. Origin mit; Werkzeuge wie curl schicken beides nicht)
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            site, origin = request.headers.get("sec-fetch-site"), request.headers.get("origin")
            if site == "cross-site" or (origin and origin.split("://", 1)[-1] != request.headers.get("host", "")):
                return JSONResponse({"detail": _t("Anfrage von einer fremden Seite abgelehnt.")}, status_code=403)
        open_paths = ("/api/health", "/api/docs", "/api/openapi.json")   # Beschreibung der Schnittstelle enthält keine Daten
        if settings.token and request.url.path.startswith("/api/") and request.url.path not in open_paths:
            given = request.headers.get("authorization", "").removeprefix("Bearer ").strip() or request.query_params.get("token", "")
            if not secrets.compare_digest(given.encode("utf-8"), settings.token.encode("utf-8")):
                return JSONResponse({"detail": _t("Zugriffsschlüssel fehlt oder ist falsch.")}, status_code=401)
        return await call_next(request)

    @app.exception_handler(Locked)
    async def _locked(_, exc: Locked):
        return JSONResponse({"detail": str(exc), "lock": exc.info.public(exc.age)}, status_code=423)

    @app.exception_handler(LockLost)
    async def _lost(_, exc: LockLost):
        return JSONResponse({"detail": str(exc)}, status_code=423)

    @app.exception_handler(LockError)
    async def _lockerr(_, exc: LockError):                     # Übergabe nicht möglich (keine Anfrage, zu früh …)
        return JSONResponse({"detail": str(exc)}, status_code=409)

    @app.exception_handler(RevisionConflict)
    async def _conflict(_, exc: RevisionConflict):
        return JSONResponse({"detail": str(exc), "revision": exc.current}, status_code=409)

    @app.exception_handler(ProjectError)
    async def _perr(_, exc: ProjectError):
        return JSONResponse({"detail": str(exc)}, status_code=409 if isinstance(exc, ProjectExists) else 400)

    @app.exception_handler(PrintError)
    async def _print(_, exc: PrintError):
        return JSONResponse({"detail": str(exc)}, status_code=400)

    @app.exception_handler(ServerLocked)
    async def _server_locked(_, exc: ServerLocked):                 # vorübergehend: Klartext, 503 mit Retry-After
        return JSONResponse({"detail": str(exc)}, status_code=503, headers={"Retry-After": "10"})

    @app.exception_handler(fontlib.FontError)
    async def _font(_, exc: fontlib.FontError):
        return JSONResponse({"detail": str(exc)}, status_code=400)

    @app.exception_handler(NotFound)
    async def _notfound(_, exc: NotFound):
        return JSONResponse({"detail": _t("Datei nicht gefunden: {path}", path=exc)}, status_code=404)

    @app.exception_handler(StorageError)
    async def _serr(_, exc: StorageError):
        return JSONResponse({"detail": _t("Speicherfehler: {error}", error=exc)}, status_code=500)

    @app.exception_handler(ValidationError)
    async def _invalid(_, exc: ValidationError):              # z. B. ein Manifest mit unsinnigen Werten
        return JSONResponse({"detail": _t("Ungültige Angaben: {error}", error=exc.errors()[0].get("msg", "") if exc.errors() else exc)}, status_code=400)

    # -- Hilfen ---------------------------------------------------------------------------
    def revision_of(if_match: str | None) -> int | None:
        """If-Match: "3", W/"3" oder 3 → 3"""
        if not if_match:
            return None
        try:
            return int(if_match.strip().removeprefix("W/").strip('"'))
        except ValueError:
            raise HTTPException(400, _t("If-Match muss eine Revision sein."))

    def cache_for(project_id: str) -> str:
        return os.path.join(settings.cache_dir, project_id)

    def remember(p: Project) -> dict:
        s = p.summary()
        registry.remember({"id": s["id"], "title": s["title"], "calendarYear": s["calendarYear"], "storage": s["storage"]})
        return s

    def get_project(project_id: str) -> Project:
        if project_id in projects:
            return projects[project_id]
        entry = registry.get(project_id)
        if not entry:
            raise HTTPException(404, _t("Projekt unbekannt. Bitte über „Projekt öffnen“ hinzufügen."))
        p = Project.open(storage_of(entry["storage"]), cache_for(project_id))
        projects[project_id] = p
        return p

    def storage_of(entry: dict):
        kind = entry.get("kind")
        if kind == "local":
            return LocalStorage(entry["location"])
        if kind == "webdav":
            cred = credentials.get(entry["location"])
            return WebDavStorage(entry["location"], cred.get("username", ""), cred.get("password", ""))
        raise HTTPException(400, _t("Speicherart {kind} wird noch nicht unterstützt.", kind=kind))

    def storage_for(req: StorageRequest):
        """Speicher aus der Anfrage; bei WebDAV Verbindung prüfen und Zugangsdaten lokal ablegen."""
        if req.url:
            try:
                st = WebDavStorage(req.url, req.username or "", req.password or "")
                st.check()
            except StorageError as e:                 # falsche Adresse oder Anmeldung: Klartext statt „Speicherfehler“
                raise HTTPException(400, str(e)) from e
            if req.username:
                credentials.set(st.describe(), req.username, req.password or "")
            return st
        if not req.path:
            raise HTTPException(400, _t("Bitte einen Ordner oder eine WebDAV-Adresse angeben."))
        st = LocalStorage(req.path)
        os.makedirs(st.root, exist_ok=True)
        return st

    def session_header(x_lichtjahr_session: str | None = Header(default=None)) -> str | None:
        return x_lichtjahr_session

    # -- Allgemein ------------------------------------------------------------------------
    @app.get("/api/health")
    def health():
        return {"ok": True, "version": __version__, "instance": settings.instance}

    @app.get("/api/projects")
    def list_projects():
        return registry.all()

    @app.post("/api/projects")
    def create_project(req: CreateProject, request: Request):
        storage = storage_for(req)
        lang = req.language if req.language in ("de", "en") else pick(request.headers.get("accept-language"))
        p = Project.create(storage, "", title=req.title or (_t("Familienkalender")), calendar_year=req.calendarYear,
                           source_year=req.sourceYear or req.calendarYear - 1, format=req.format, language=lang)
        man, _ = p.load()
        p.cache_dir = cache_for(man.id)
        projects[man.id] = p
        return remember(p)

    @app.post("/api/projects/open")
    def open_project(req: OpenProject):
        p = Project.open(storage_for(req), "")
        man, _ = p.load()
        p.cache_dir = cache_for(man.id)
        projects[man.id] = p
        return remember(p)

    @app.get("/api/projects/{project_id}")
    def project_summary(project_id: str):
        return get_project(project_id).summary()

    @app.delete("/api/projects/{project_id}")
    def forget_project(project_id: str):
        """Entfernt das Projekt nur aus der Liste dieses Rechners; der Ordner bleibt unberührt.
        Zugangsdaten eines WebDAV-Ordners werden mit entfernt, wenn kein anderes Projekt sie braucht."""
        projects.pop(project_id, None)
        entry = registry.get(project_id)
        registry.forget(project_id)
        if entry and entry["storage"].get("kind") == "webdav":
            loc = entry["storage"]["location"]
            if not any(e["storage"].get("location") == loc for e in registry.all()):
                credentials.forget(loc)
        return {"ok": True}

    # -- Sperre ---------------------------------------------------------------------------
    @app.get("/api/projects/{project_id}/lock")
    def lock_status(project_id: str, session: str | None = Depends(session_header)):
        p = get_project(project_id)
        info, _ = p.lock.read()
        return {"lock": info.public(p.lock.age()) if info else None, "request": Handover(p.lock).public(session),
                "stamp": p.stamp()}

    @app.post("/api/projects/{project_id}/lock")
    def acquire_lock(project_id: str, req: LockRequest, session: str | None = Depends(session_header)):
        p = get_project(project_id)
        sid = session or new_session()
        info = p.lock.acquire(sid, req.holder or getpass.getuser())
        Handover(p.lock).clear(sid)          # eigene Anfrage ist erledigt
        notes = p.recover(sid)              # unterbrochene Verschiebungen jetzt, unter Sperre, aufräumen
        return {"session": sid, "lock": info.public(), "recovered": notes}

    @app.post("/api/projects/{project_id}/lock/heartbeat")
    def heartbeat(project_id: str, req: LockRequest | None = None, session: str | None = Depends(session_header)):
        if not session:
            raise HTTPException(400, _t("Sitzung fehlt."))
        lock = get_project(project_id).lock
        info = lock.heartbeat(session, req.holder if req else None)
        return {"lock": info.public(), "request": Handover(lock).public(session)}

    # Übergabe: anfragen (wer nur ansieht), beantworten oder übergeben (wer bearbeitet), notfalls übernehmen
    @app.post("/api/projects/{project_id}/lock/request")
    def request_lock(project_id: str, req: LockRequest, session: str | None = Depends(session_header)):
        lock = get_project(project_id).lock
        sid = session or new_session()
        Handover(lock).ask(sid, req.holder or getpass.getuser())
        return {"session": sid, "request": Handover(lock).public(sid)}

    @app.post("/api/projects/{project_id}/lock/answer")
    def answer_request(project_id: str, req: HandoverAnswer, session: str | None = Depends(session_header)):
        lock = get_project(project_id).lock
        Handover(lock).answer(session or "", req.status, req.minutes)
        return {"request": Handover(lock).public(session)}

    @app.post("/api/projects/{project_id}/lock/handover")
    def hand_over(project_id: str, session: str | None = Depends(session_header)):
        return {"lock": Handover(get_project(project_id).lock).give(session or "").public()}

    @app.post("/api/projects/{project_id}/lock/force")
    def force_lock(project_id: str, req: LockRequest, session: str | None = Depends(session_header)):
        p = get_project(project_id)
        info = Handover(p.lock).force(session or "", req.holder or "")
        notes = p.recover(session or "")
        return {"session": session, "lock": info.public(), "recovered": notes}

    @app.delete("/api/projects/{project_id}/lock")
    def release_lock(project_id: str, session: str | None = Depends(session_header)):
        if session:
            get_project(project_id).lock.release(session)
        return {"ok": True}

    # -- Manifest -------------------------------------------------------------------------
    @app.get("/api/projects/{project_id}/manifest")
    def get_manifest(project_id: str):
        p = get_project(project_id)
        stamp = p.stamp()                      # vor dem Lesen: ändert sich die Datei dazwischen, lädt man eben noch einmal
        man, _ = p.load()
        return {**man.model_dump(), "stamp": stamp}

    @app.put("/api/projects/{project_id}/manifest")
    def put_manifest(project_id: str, body: dict[str, Any], session: str | None = Depends(session_header),
                     if_match: str | None = Header(default=None)):
        p = get_project(project_id)
        expected = revision_of(if_match)
        current, _ = p.load()
        man = Manifest.model_validate({**body, "id": current.id, "assets": body.get("assets", [a.model_dump() for a in current.assets])})
        saved = p.save(man, session=session, expected_revision=expected)
        return {"revision": saved.revision, "updated": saved.updated}

    @app.patch("/api/projects/{project_id}/editor")
    def put_editor(project_id: str, body: dict[str, Any], session: str | None = Depends(session_header),
                   if_match: str | None = Header(default=None)):
        """Nur den Gestaltungsstand speichern (häufigster Fall beim automatischen Speichern)."""
        p = get_project(project_id)
        man, etag = p.load()
        if if_match and revision_of(if_match) != man.revision:
            raise RevisionConflict(man.revision)
        man.editor = body
        saved = p.save(man, session=session, expected_revision=man.revision, etag=etag)
        return {"revision": saved.revision, "updated": saved.updated}

    @app.post("/api/projects/{project_id}/save")
    def save_state(project_id: str, req: SaveRequest, session: str | None = Depends(session_header)):
        """Automatisches Speichern des Editors: Gestaltungsstand plus Bildtexte, Favoriten und
        aussortierte Fotos in einer Revision. Schutz vor zwei Schreibern bietet die Sperre."""
        saved = get_project(project_id).save_state(session, req.editor, calendar_year=req.calendarYear,
                                                   format=req.format, assets=req.assets, printer=req.printerProfileId)
        return {"revision": saved.revision, "updated": saved.updated}

    @app.post("/api/projects/{project_id}/export")
    async def save_export(project_id: str, file: UploadFile = File(...), session: str | None = Depends(session_header)):
        path = get_project(project_id).save_export(session, file.filename or "Kalender.pdf", await file.read())
        return {"path": path}

    @app.post("/api/projects/{project_id}/export/print")
    async def print_export(project_id: str, file: UploadFile = File(...), printer: str = Form(...),
                           title: str = Form(default="Kalender"), standard: str = Form(default="x1a"), tune: bool = Form(default=False),
                           session: str | None = Depends(session_header)):
        """Druck-PDF: Fotos mit dem Farbprofil der Druckerei nach CMYK, PDF/X-1a oder PDF/X-4, Preflight; Ablage in Export/."""
        p = get_project(project_id)
        p.lock.check(session)
        profile = printers.get(printer)
        if standard not in STANDARDS:
            raise PrintError(_t("Unbekannter PDF/X-Standard."))
        data = await file.read()

        man, _ = p.load()

        def original(asset_id: str) -> bytes | None:          # für Fotos mit eigenem Farbraum (Display P3 …)
            a = man.asset(asset_id)
            return p.storage.read(a.path)[0] if a else None
        pdf, report = await run_in_threadpool(lambda: make_print_pdf(data, profile, title, standard=standard, original=original, tune=tune))
        path = p.save_export(session, file.filename or "Kalender-Druck.pdf", pdf)
        return {"path": path, "size": len(pdf), "report": report}

    @app.get("/api/projects/{project_id}/export/{name}")
    def get_export(project_id: str, name: str):
        p = get_project(project_id)
        safe = os.path.basename(name)
        if not safe.lower().endswith(".pdf"):
            raise HTTPException(404, _t("Datei nicht gefunden."))
        local = p.storage.local_path(f"{EXPORT_DIR}/{safe}")
        if local:
            if not os.path.exists(local):
                raise HTTPException(404, _t("Datei nicht gefunden."))
            return FileResponse(local, media_type="application/pdf", filename=safe)
        try:                                            # WebDAV: über den Speicher holen
            data, _ = p.storage.read(f"{EXPORT_DIR}/{safe}")
        except NotFound:
            raise HTTPException(404, _t("Datei nicht gefunden."))
        return Response(data, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{safe}"'})

    # -- Druckprofile ---------------------------------------------------------------------
    @app.get("/api/printers")
    def list_printers():
        """Druckprofile; je verfügbarem Profil das Tiefschwarz, das die Oberfläche für schwarze Flächen nimmt."""
        out = []
        for p in printers.all():
            d = p.public()
            try:
                d["richBlack"] = rich_black(p) if p.available else None
            except (OSError, ImageCms.PyCMSError):
                d["richBlack"] = None
            out.append(d)
        return out

    @app.post("/api/printers")
    async def add_printer(file: UploadFile = File(...), name: str | None = Form(default=None), tac: int | None = Form(default=None),
                          bleed: float | None = Form(default=None), intent: str | None = Form(default=None)):
        data = await file.read()
        if len(data) > 20_000_000:
            raise HTTPException(400, _t("Die Datei ist zu groß für ein ICC-Profil."))
        return printers.add(data, name, tac=tac, bleed=bleed, intent=intent).public()

    @app.get("/api/printers/{printer_id}/tune")
    def printer_tune(printer_id: str):
        """Druckausgleich für dieses Profil (Tonkurve, Stärke, Schärfung); die Oberfläche rechnet die Kurve ein."""
        return print_tune(printers.get(printer_id))

    @app.post("/api/printers/{printer_id}/proof-colors")
    def printer_proof_colors(printer_id: str, req: ProofColors):
        """Vektorfarben (CMYK) so, wie sie gedruckt erscheinen, für die Druckansicht der Oberfläche."""
        if any(len(c) != 4 or not all(0 <= v <= 1 for v in c) for c in req.colors.values()):   # auch NaN fällt hier heraus
            raise HTTPException(400, _t("CMYK-Werte müssen vier Zahlen zwischen 0 und 1 sein."))
        return proof_colors(printers.get(printer_id), req.colors, req.paper)

    # -- Schriften -------------------------------------------------------------------------
    # Verzeichnis und Vorschau der Google Fonts kommen in den Zwischenspeicher des Dienstes; ins Projekt
    # (.lichtjahr/fonts) kommt eine Schrift erst, wenn sie gewählt wird – dann haben sie alle, die mitarbeiten.
    @app.get("/api/fonts/google")
    def google_catalog():
        return {"families": fontlib.catalog(settings.cache_dir)}

    def google_info(family: str) -> dict:
        entry = next((f for f in fontlib.catalog(settings.cache_dir) if f["family"] == family), None)
        if entry is None:
            raise HTTPException(404, _t("„{family}“ gibt es bei Google Fonts nicht.", family=family))
        return fontlib.google_files(family, settings.cache_dir, entry["weights"])

    @app.get("/api/fonts/google/{family}")
    def google_font(family: str):
        info = google_info(family)
        return {**info, "urls": {cut: f"api/fonts/google/{quote(family)}/{cut}.ttf" for cut in info["files"]}}

    @app.get("/api/fonts/google/{family}/{cut}.ttf")
    def google_font_file(family: str, cut: str):
        info = google_info(family)
        if cut not in info["files"]:
            raise HTTPException(404, _t("Unbekannte Schriftdatei."))
        path = os.path.join(settings.cache_dir, "fonts", "google", fontlib.slug(family), info["files"][cut])
        return FileResponse(path, media_type="font/ttf", headers={"Cache-Control": "max-age=86400"})

    @app.get("/api/projects/{project_id}/fonts")
    def list_fonts(project_id: str):
        return {"fonts": fontlib.project_fonts(get_project(project_id).storage)}

    @app.post("/api/projects/{project_id}/fonts")
    async def add_font(project_id: str, google: str | None = Form(default=None), regular: UploadFile | None = File(default=None),
                       bold: UploadFile | None = File(default=None), session: str | None = Depends(session_header)):
        """Schrift ins Projekt: eine Google-Schrift (Feld ``google``) oder eigene Dateien (``regular``, ``bold``)."""
        p = get_project(project_id)
        p.lock.check(session)
        if google:
            info = await run_in_threadpool(google_info, google)
            folder = os.path.join(settings.cache_dir, "fonts", "google", fontlib.slug(google))
            files = {}
            for cut, name in info["files"].items():
                with open(os.path.join(folder, name), "rb") as fh:
                    files[cut] = fh.read()
            entry = fontlib.add_to_project(p.storage, google, files, "google", info["license"], info["missing"])
        elif regular is not None:
            reg = await regular.read()
            bd = await bold.read() if bold is not None else None
            files, meta = await run_in_threadpool(fontlib.from_uploads, reg, bd)
            family = meta["family"] or os.path.splitext(regular.filename or "")[0] or _t("Eigene Schrift")
            entry = fontlib.add_to_project(p.storage, family, files, "upload", _t("eigene Datei"), meta["missing"])
        else:
            raise HTTPException(400, _t("Bitte eine Google-Schrift wählen oder eine Schriftdatei hochladen."))
        return entry

    @app.get("/api/projects/{project_id}/fonts/{name}")
    def project_font_file(project_id: str, name: str):
        try:
            data = fontlib.font_file(get_project(project_id).storage, name)
        except NotFound:
            raise HTTPException(404, _t("Die Schriftdatei fehlt im Projektordner."))
        return Response(data, media_type="font/ttf", headers={"Cache-Control": "max-age=3600"})

    @app.delete("/api/printers/{printer_id}")
    def delete_printer(printer_id: str):
        printers.remove(printer_id)
        return {"ok": True}

    # -- Fotos ----------------------------------------------------------------------------
    @app.post("/api/projects/{project_id}/scan")
    def scan(project_id: str, session: str | None = Depends(session_header)):
        return get_project(project_id).scan(session).as_dict()

    @app.get("/api/projects/{project_id}/assets")
    def assets(project_id: str):
        man, _ = get_project(project_id).load()
        return [a.model_dump() for a in man.assets]

    def asset_or_404(p: Project, asset_id: str):
        man, _ = p.load()
        a = man.asset(asset_id)
        if not a:
            raise HTTPException(404, _t("Foto nicht gefunden."))
        return a

    @app.get("/api/projects/{project_id}/assets/{asset_id}/thumb")
    def thumb(project_id: str, asset_id: str, size: int = 360, fx: str = ""):
        """Vorschau; mit ``fx`` (z. B. „f0.6n0.4“) mit Gegenlicht-Ausgleich und Rauschminderung."""
        p = get_project(project_id)
        a = asset_or_404(p, asset_id)
        eff = detail.parse_fx(fx) if detail.available() else None
        try:
            path = p.detail_thumbnail(a, size, eff) if eff else p.thumbnail(a, size)
        except NotFound:
            raise HTTPException(404, _t("Die Datei fehlt im Projektordner."))
        except (OSError, ValueError, Image.DecompressionBombError) as e:   # beschädigte oder unlesbare Bilddatei
            raise HTTPException(422, _t("Das Foto „{name}“ lässt sich nicht lesen.", name=os.path.basename(a.path))) from e
        return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=31536000, immutable",
                                                                     "ETag": f'"{a.contentHash}_{size}_{detail.fx_key(eff)}"'})

    @app.post("/api/projects/{project_id}/quality")
    def quality(project_id: str, req: FacesRequest):
        """Rauschen und Gegenlicht der angefragten Fotos mit Vorschlag; ``available`` ist falsch ohne OpenCV."""
        p = get_project(project_id)
        if not detail.available():
            return {"available": False, "quality": {}}
        man, _ = p.load()
        out = {}
        for aid in dict.fromkeys(req.ids):
            a = man.asset(aid)
            if a and a.status != "missing":
                try:
                    out[aid] = p.quality(a)
                except Exception:                              # ein unlesbares Foto hält die anderen nicht auf
                    continue
        return {"available": True, "quality": out}

    @app.post("/api/projects/{project_id}/faces")
    def faces(project_id: str, req: FacesRequest):
        """Gesichter (Position, nicht Person) für die angefragten Fotos. ``available`` ist falsch ohne OpenCV."""
        p = get_project(project_id)
        if not facedet.available():
            return {"available": False, "faces": {}}
        man, _ = p.load()
        out = {}
        for aid in dict.fromkeys(req.ids):
            a = man.asset(aid)
            if a and a.status != "missing":
                try:
                    out[aid] = p.faces(a)
                except Exception:                              # ein unlesbares Foto hält die anderen nicht auf
                    out[aid] = []
        return {"available": True, "faces": out}

    # -- Wer ist wie oft auf den Fotos ------------------------------------------------------
    @app.get("/api/people/model")
    def people_model():
        return {"available": facedet.available(), "ready": facedet.recognizer_ready(settings.data_dir), "size": facedet.REC_SIZE}

    @app.post("/api/people/model")
    def people_model_download():
        """Erkennungsmodell einmalig laden (OpenCV Zoo, 10 MB, Prüfsumme wird kontrolliert)."""
        if not facedet.available():
            raise HTTPException(400, _t("Für die Gesichtserkennung fehlt OpenCV im Dienst."))
        if not facedet.recognizer_ready(settings.data_dir):
            try:
                facedet.download_recognizer(settings.data_dir)
            except Exception as e:
                raise HTTPException(502, _t("Das Erkennungsmodell ließ sich nicht laden: {error}", error=e))
        return {"available": True, "ready": True, "size": facedet.REC_SIZE}

    @app.post("/api/projects/{project_id}/people")
    def people(project_id: str, req: FacesRequest):
        """Gesichter mit Merkmalen für die angefragten Fotos; das Gruppieren nach Personen macht die Oberfläche."""
        p = get_project(project_id)
        if not facedet.recognizer_ready(settings.data_dir):
            return {"ready": False, "faces": {}}
        man, _ = p.load()
        out = {}
        for aid in dict.fromkeys(req.ids):
            a = man.asset(aid)
            if a and a.status != "missing":
                try:
                    out[aid] = p.face_features(a, settings.data_dir)
                except Exception:                              # ein unlesbares Foto hält die anderen nicht auf
                    out[aid] = []
        return {"ready": True, "faces": out}

    @app.get("/api/projects/{project_id}/assets/{asset_id}/proof")
    def proof(project_id: str, asset_id: str, printer: str, size: int = 1600, paper: bool = True, gamut: bool = False,
              adj: str = "", tune: bool = False, fx: str = ""):
        """Softproof: Vorschaubild so, wie es mit dem Druckprofil gedruckt aussieht (zwischengespeichert)."""
        p = get_project(project_id)
        a = asset_or_404(p, asset_id)
        profile = printers.get(printer)
        size = max(64, min(2400, size))
        m, lut = parse_adjust(adj)
        lut = compose_lut(lut, print_tune(profile)["lut"] if tune else None)
        eff = detail.parse_fx(fx) if detail.available() else None
        tag = hashlib.sha1(f"{m};{lut}".encode()).hexdigest()[:10] if (m or lut) else "0"
        key = (f"v3_{a.contentHash}_{size}_{profile.id}_{profile.intent}_{int(paper)}{int(gamut)}_{tag}"
               f"_{detail.fx_key(eff) or '0'}{detail.VERSION if eff else ''}_{int(os.path.getmtime(profile.path))}")
        path = os.path.join(p.cache_dir, "proof", a.contentHash[:2], key + ".jpg")
        if not os.path.exists(path):
            try:
                src = p.detail_thumbnail(a, size, eff) if eff else p.thumbnail(a, size)
            except NotFound:
                raise HTTPException(404, _t("Die Datei fehlt im Projektordner."))
            with Image.open(src) as im:
                im.load()
                if m or lut:                                   # Rezept des Fotos und Druckausgleich wie im Druck-PDF
                    im = apply_adjust(im, m, lut)
                out = proof_image(im, profile, paper=paper, gamut=gamut)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            tmp = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
            out.save(tmp, "JPEG", quality=88)
            os.replace(tmp, path)
        return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=31536000, immutable"})

    @app.get("/api/projects/{project_id}/assets/{asset_id}/loupe")
    def loupe(project_id: str, asset_id: str, cx: float = .5, cy: float = .5, w: int = 480, h: int = 320, scale: float = 1.0,
              pw: int = 0, fx: str = "", adj: str = "", printer: str = "", tune: bool = False, proof: bool = False,
              paper: bool = True):
        """Drucklupe: Ausschnitt um (cx, cy) (Bruchteile des Fotos) in Druckauflösung, ``scale`` Druckpixel je
        Fotopixel (bei einem Foto ``pw`` Pixel breit, wie die Oberfläche es kennt), ``w`` × ``h`` Druckpixel. Gerechnet wie das Druck-PDF: Original in voller Größe mit
        Detailbearbeitung, Rezept, Druckausgleich und Ausgabeschärfung; mit ``proof`` als Softproof."""
        p = get_project(project_id)
        a = asset_or_404(p, asset_id)
        w, h = max(32, min(1600, w)), max(32, min(1600, h))
        scale = max(0.02, min(4.0, scale))
        profile = printers.get(printer) if printer else None
        eff = detail.parse_fx(fx) if detail.available() else None
        try:
            src = p.master(a, eff)
        except NotFound:
            raise HTTPException(404, _t("Die Datei fehlt im Projektordner."))
        if pw > 0:                                             # Oberfläche kennt das Foto evtl. in anderer Größe
            scale = scale * pw / src.width
        bw, bh = min(src.width, w / scale), min(src.height, h / scale)        # Ausschnitt im Foto, am Rand eingerückt
        x0 = max(0.0, min(src.width - bw, cx * src.width - bw / 2))
        y0 = max(0.0, min(src.height - bh, cy * src.height - bh / 2))
        out_w, out_h = max(1, round(bw * scale)), max(1, round(bh * scale))
        im = src.resize((out_w, out_h), Image.Resampling.LANCZOS, box=(x0, y0, x0 + bw, y0 + bh))
        if src.info.get("icc_profile"):
            im.info["icc_profile"] = src.info["icc_profile"]
        m, lut = parse_adjust(adj)
        tuned = print_tune(profile) if profile and tune else None
        lut = compose_lut(lut, tuned and tuned["lut"])
        if m or lut:
            im = apply_adjust(im, m, lut)
        if tuned:
            im = sharpen_for_print(im, tuned)
        if profile and proof:
            im = proof_image(im, profile, paper=paper)
        buf = io.BytesIO()
        icc = im.info.get("icc_profile")
        im.save(buf, "JPEG", quality=92, subsampling=0, **({"icc_profile": icc} if icc else {}))
        box = [x0 / src.width, y0 / src.height, bw / src.width, bh / src.height]
        return Response(buf.getvalue(), media_type="image/jpeg",
                        headers={"Cache-Control": "private, max-age=600", "X-Lichtjahr-Box": ",".join(f"{v:.5f}" for v in box)})

    @app.get("/api/projects/{project_id}/assets/{asset_id}/original")
    def original(project_id: str, asset_id: str, fx: str = ""):
        """Originaldatei; HEIC und TIFF als JPEG in voller Größe, weil Browser sie nicht lesen (zwischengespeichert).
        Mit ``fx`` in voller Größe mit Gegenlicht-Ausgleich und Rauschminderung (für den PDF-Entwurf)."""
        p = get_project(project_id)
        a = asset_or_404(p, asset_id)
        eff = detail.parse_fx(fx) if detail.available() else None
        if eff:
            try:
                return FileResponse(p.detail_original(a, eff), media_type="image/jpeg")
            except NotFound:
                raise HTTPException(404, _t("Die Datei fehlt im Projektordner."))
        if os.path.splitext(a.path)[1].lower() not in BROWSER_EXT:
            path = os.path.join(p.cache_dir, "browser", a.contentHash[:2], a.contentHash + ".jpg")
            if not os.path.exists(path):
                try:
                    data, _ = p.storage.read(a.path)
                except NotFound:
                    raise HTTPException(404, _t("Die Datei fehlt im Projektordner."))
                os.makedirs(os.path.dirname(path), exist_ok=True)
                tmp = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
                with open(tmp, "wb") as fh:
                    fh.write(browser_copy(data))
                os.replace(tmp, path)
            return FileResponse(path, media_type="image/jpeg")
        local = p.storage.local_path(a.path)
        if local and os.path.exists(local):
            return FileResponse(local)
        try:
            data, _ = p.storage.read(a.path)
        except NotFound:
            raise HTTPException(404, _t("Die Datei fehlt im Projektordner."))
        return Response(data, media_type=mimetypes.guess_type(a.path)[0] or "application/octet-stream")

    @app.post("/api/projects/{project_id}/assets")
    async def upload(project_id: str, file: UploadFile = File(...), month: str | None = Form(default=None),
                     session: str | None = Depends(session_header)):
        p = get_project(project_id)
        try:
            m = int(month) if month not in (None, "", "none") else None
        except ValueError:
            m = -1
        if m is not None and not 0 <= m <= 11:
            raise HTTPException(400, _t("Monat muss zwischen 0 (Januar) und 11 (Dezember) liegen."))
        a, duplicate = p.add_file(session, file.filename or "foto.jpg", await file.read(), m)
        return {**a.model_dump(), "duplicate": duplicate}

    @app.get("/api/immich/connection")
    def immich_connection():
        config = immich.connection(credentials)
        return {"origin": config[0] if config else None, "editable": not settings.token}

    @app.put("/api/immich/connection")
    def save_immich_connection(req: ImmichConnection):
        if settings.token:
            raise HTTPException(403, _t("Die Immich-Verbindung kann nur am Rechner mit dem Dienst geändert werden."))
        return {"origin": immich.save_connection(credentials, req.origin, req.key)}

    @app.post("/api/projects/{project_id}/immich/albums/{album_id}")
    def immich_album(project_id: str, album_id: UUID, session: str | None = Depends(session_header)):
        get_project(project_id).lock.check(session)
        with immich.client(credentials) as http:
            return {"assets": immich.album_images(http, album_id)}

    @app.post("/api/projects/{project_id}/immich/assets/{asset_id}")
    def immich_import(project_id: str, asset_id: UUID, req: MoveRequest,
                      session: str | None = Depends(session_header)):
        p = get_project(project_id)
        p.lock.check(session)
        with immich.client(credentials) as http:
            asset = immich.metadata(http, "assets", asset_id)
            if asset.get("type") != "IMAGE" or not asset.get("originalFileName"):
                raise HTTPException(400, _t("Das Immich-Element ist kein importierbares Foto."))
            data = immich.original(http, asset_id)
        month = req.month if req.month is not None else immich.capture_month(asset)
        a, duplicate = p.add_file(session, asset["originalFileName"], data, month)
        return {**a.model_dump(), "duplicate": duplicate}

    @app.post("/api/projects/{project_id}/assets/{asset_id}/move")
    def move(project_id: str, asset_id: str, req: MoveRequest, session: str | None = Depends(session_header)):
        return get_project(project_id).move_to_month(session, asset_id, req.month).model_dump()

    @app.post("/api/projects/{project_id}/assets/{asset_id}/copy")
    def copy(project_id: str, asset_id: str, req: MoveRequest, session: str | None = Depends(session_header)):
        return get_project(project_id).copy_to_month(session, asset_id, req.month).model_dump()

    # -- Entwurfsrettung ------------------------------------------------------------------
    def draft_path(project_id: str) -> str:
        if not re.fullmatch(r"p_[0-9a-f]{12}", project_id):   # die ID landet im Dateinamen
            raise HTTPException(404, _t("Projekt unbekannt. Bitte über „Projekt öffnen“ hinzufügen."))
        return os.path.join(settings.data_dir, "drafts", f"{project_id}.json")

    @app.put("/api/projects/{project_id}/draft")
    def save_draft(project_id: str, body: dict[str, Any]):
        """Rettet den Stand des Editors lokal, wenn das Speichern im Projekt gerade nicht möglich ist
        (Sperre verloren, Verbindung weg). Liegt nur auf diesem Rechner."""
        path = draft_path(project_id)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(body, fh, ensure_ascii=False)
        os.replace(tmp, path)
        return {"ok": True}

    @app.delete("/api/projects/{project_id}/draft")
    def delete_draft(project_id: str):
        path = draft_path(project_id)
        if os.path.exists(path):
            os.unlink(path)
        return {"ok": True}

    @app.get("/api/projects/{project_id}/draft")
    def get_draft(project_id: str):
        path = draft_path(project_id)
        if not os.path.exists(path):
            return Response(status_code=204)          # kein Entwurf – der Normalfall
        return FileResponse(path, media_type="application/json")

    # -- Oberfläche -----------------------------------------------------------------------
    if static_dir and os.path.isdir(static_dir):
        app.mount("/", StaticFiles(directory=static_dir, html=True), name="app")

    return app
