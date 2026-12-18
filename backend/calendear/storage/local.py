"""Local project folder.

Atomicity:
* Exclusive creation via ``O_CREAT | O_EXCL``.
* Replacing via a temporary file + ``os.replace``; the ETag comparison before it is protected by a file lock on
  ``.calendear/.cas`` against other processes on the same machine (``flock``, on Windows ``msvcrt.locking``).
* Moving without overwriting via ``os.link`` + ``os.unlink`` (fails if the target exists).
"""

from __future__ import annotations

import contextlib
import hashlib
import os
import time
import shutil
import tempfile
from typing import Iterator

from .base import AlreadyExists, Conflict, Entry, NotFound, StorageError
from ..i18n import _t


def _patient(fn, *args):
    """Windows: replacing and opening briefly fail with PermissionError while another process has the file
    open (e.g. two heartbeats of the same session on lock.json). Then wait briefly and try again,
    about two seconds in total. Other systems don't have this case."""
    if os.name != "nt":
        return fn(*args)
    for attempt in range(40):
        try:
            return fn(*args)
        except PermissionError:
            if attempt == 39:
                raise
            time.sleep(0.01 * (1 + attempt // 8))

try:                                   # Unix: flock; Windows has no fcntl, there msvcrt locks one byte of the file
    import fcntl
except ImportError:                    # pragma: no cover - Windows only
    fcntl = None
    import msvcrt


def etag_of(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:32]


class LocalStorage:
    kind = "local"

    def __init__(self, root: str) -> None:
        self.root = os.path.abspath(os.path.expanduser(root))

    # -- Helpers ---------------------------------------------------------------------------
    def describe(self) -> str:
        return self.root

    def _abs(self, path: str) -> str:
        p = os.path.normpath(os.path.join(self.root, *path.split("/")))
        if p != self.root and not p.startswith(self.root + os.sep):
            raise StorageError(_t("Path outside the project folder: {path}", path=path))
        return p

    @staticmethod
    def _read_bytes(p: str) -> bytes:
        def read():
            with open(p, "rb") as fh:
                return fh.read()
        return _patient(read)

    @contextlib.contextmanager
    def _cas_lock(self):
        lock_dir = os.path.join(self.root, ".calendear")
        os.makedirs(lock_dir, exist_ok=True)
        with open(os.path.join(lock_dir, ".cas"), "a+b") as fh:
            if fcntl is not None:
                fcntl.flock(fh, fcntl.LOCK_EX)
                try:
                    yield
                finally:
                    fcntl.flock(fh, fcntl.LOCK_UN)
                return
            fh.seek(0)
            while True:                 # LK_LOCK would give up after 10 s; this way we wait until the lock is free
                try:
                    msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
                    break
                except OSError:
                    time.sleep(0.01)
            try:
                yield
            finally:
                fh.seek(0)
                msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)

    def _atomic_write(self, abs_path: str, data: bytes) -> None:
        os.makedirs(os.path.dirname(abs_path), exist_ok=True)
        fd, tmp = tempfile.mkstemp(prefix=".tmp-", dir=os.path.dirname(abs_path))
        try:
            with os.fdopen(fd, "wb") as fh:
                fh.write(data)
                fh.flush()
                os.fsync(fh.fileno())
            _patient(os.replace, tmp, abs_path)
        except BaseException:
            with contextlib.suppress(FileNotFoundError):
                os.unlink(tmp)
            raise

    # -- Reading ---------------------------------------------------------------------------
    def exists(self, path: str) -> bool:
        return os.path.exists(self._abs(path))

    def stat(self, path: str) -> Entry:
        try:
            st = os.stat(self._abs(path))
        except FileNotFoundError as e:
            raise NotFound(path) from e
        return Entry(path=path, size=st.st_size, mtime_ns=st.st_mtime_ns, is_dir=os.path.isdir(self._abs(path)))

    def age(self, path: str) -> float:
        """Seconds since the last write (clock of this machine or of the file server)."""
        try:
            return max(0.0, time.time() - os.stat(self._abs(path)).st_mtime)
        except FileNotFoundError as e:
            raise NotFound(path) from e

    def version(self, path: str) -> str:
        """Version of the file from modification time (nanoseconds) and size, without reading it."""
        try:
            st = os.stat(self._abs(path))
        except FileNotFoundError as e:
            raise NotFound(path) from e
        return f"{st.st_mtime_ns}-{st.st_size}"

    def walk(self, prefix: str) -> Iterator[Entry]:
        base = self._abs(prefix)
        if not os.path.isdir(base):
            return
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames[:] = sorted(d for d in dirnames if not d.startswith("."))
            rel_dir = os.path.relpath(dirpath, self.root).replace(os.sep, "/")
            yield Entry(path=rel_dir, size=0, mtime_ns=0, is_dir=True)
            for name in sorted(filenames):
                if name.startswith("."):
                    continue
                st = os.stat(os.path.join(dirpath, name))
                yield Entry(path=f"{rel_dir}/{name}", size=st.st_size, mtime_ns=st.st_mtime_ns)

    def read(self, path: str) -> tuple[bytes, str]:
        try:
            data = self._read_bytes(self._abs(path))
        except FileNotFoundError as e:
            raise NotFound(path) from e
        return data, etag_of(data)

    def open_read(self, path: str):
        try:
            return _patient(open, self._abs(path), "rb")
        except FileNotFoundError as e:
            raise NotFound(path) from e

    def local_path(self, path: str) -> str | None:
        return self._abs(path)

    # -- Writing ---------------------------------------------------------------------------
    def write(self, path: str, data: bytes) -> str:
        self._atomic_write(self._abs(path), data)
        return etag_of(data)

    def create_exclusive(self, path: str, data: bytes) -> str:
        """Creates the file only if it does not exist yet – and right away with its complete content.
        Write to a temporary file first, then attach it to the target name with ``os.link``; ``link``
        fails if the target exists. That way no other process ever sees a half-written file."""
        p = self._abs(path)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        fd, tmp = tempfile.mkstemp(prefix=".tmp-", dir=os.path.dirname(p))
        try:
            with os.fdopen(fd, "wb") as fh:
                fh.write(data)
                fh.flush()
                os.fsync(fh.fileno())
            try:
                os.link(tmp, p)
            except FileExistsError as e:
                raise AlreadyExists(path) from e
            except OSError:
                # File systems without hard links: create exclusively, write the content under the CAS lock
                with self._cas_lock():
                    try:
                        fd2 = os.open(p, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
                    except FileExistsError as e:
                        raise AlreadyExists(path) from e
                    with os.fdopen(fd2, "wb") as fh:
                        fh.write(data)
        finally:
            with contextlib.suppress(FileNotFoundError):
                os.unlink(tmp)
        return etag_of(data)

    def replace(self, path: str, data: bytes, if_match: str | None) -> str:
        p = self._abs(path)
        with self._cas_lock():
            if if_match is not None:
                try:
                    current = etag_of(self._read_bytes(p))
                except FileNotFoundError as e:
                    raise Conflict(_t("{path} no longer exists", path=path)) from e
                if current != if_match:
                    raise Conflict(_t("{path} was changed in the meantime", path=path))
            self._atomic_write(p, data)
        return etag_of(data)

    def delete(self, path: str, if_match: str | None = None) -> None:
        p = self._abs(path)
        with self._cas_lock():
            if if_match is not None:
                try:
                    if etag_of(self._read_bytes(p)) != if_match:
                        raise Conflict(_t("{path} was changed in the meantime", path=path))
                except FileNotFoundError as e:
                    raise NotFound(path) from e
            try:
                os.unlink(p)
            except FileNotFoundError as e:
                raise NotFound(path) from e

    def move(self, src: str, dst: str) -> None:
        """Moves byte for byte and never overwrites an existing target."""
        s, d = self._abs(src), self._abs(dst)
        if not os.path.exists(s):
            raise NotFound(src)
        os.makedirs(os.path.dirname(d), exist_ok=True)
        try:
            os.link(s, d)               # fails if the target exists
        except FileExistsError as e:
            raise AlreadyExists(dst) from e
        except OSError:
            # File systems without hard links: only move if the target is free
            if os.path.exists(d):
                raise AlreadyExists(dst)
            shutil.move(s, d)
            return
        os.unlink(s)

    def copy(self, src: str, dst: str) -> None:
        s, d = self._abs(src), self._abs(dst)
        if os.path.exists(d):
            raise AlreadyExists(dst)
        os.makedirs(os.path.dirname(d), exist_ok=True)
        shutil.copy2(s, d)

    def makedirs(self, path: str) -> None:
        os.makedirs(self._abs(path), exist_ok=True)
