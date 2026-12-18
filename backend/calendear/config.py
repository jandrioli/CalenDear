"""Places on the local machine: list of known projects, preview cache, drafts.

None of this is in the project folder. Default per operating system:

- Linux (XDG): ``~/.local/share/calendear`` (data) and ``~/.cache/calendear`` (previews)
- macOS: ``~/Library/Application Support/CalenDear`` and ``~/Library/Caches/CalenDear``
- Windows: ``%LOCALAPPDATA%\\CalenDear`` and ``%LOCALAPPDATA%\\CalenDear\\Cache``

Anyone who already has a data folder in the Linux location (earlier versions used it everywhere) keeps it.
"""

from __future__ import annotations

import json
import os
import secrets
import sys
import threading
from dataclasses import dataclass, field


def _xdg(var: str, fallback: str) -> str:
    return os.environ.get(var) or os.path.expanduser(fallback)


def default_dirs(platform: str | None = None) -> tuple[str, str]:
    """(data folder, cache folder) for this operating system."""
    platform = platform or sys.platform
    xdg = (os.path.join(_xdg("XDG_DATA_HOME", "~/.local/share"), "calendear"),
           os.path.join(_xdg("XDG_CACHE_HOME", "~/.cache"), "calendear"))
    if platform.startswith("linux") or "XDG_DATA_HOME" in os.environ or os.path.isdir(xdg[0]):
        return xdg
    if platform == "darwin":
        lib = os.path.expanduser("~/Library")
        return os.path.join(lib, "Application Support", "CalenDear"), os.path.join(lib, "Caches", "CalenDear")
    if platform == "win32":
        base = os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~/AppData/Local"), "CalenDear")
        return base, os.path.join(base, "Cache")
    return xdg


@dataclass
class Settings:
    data_dir: str
    cache_dir: str
    token: str | None = None
    instance: str = field(default_factory=lambda: secrets.token_hex(8))   # recognizes our own running instance

    @classmethod
    def default(cls, data_dir: str | None = None, cache_dir: str | None = None, token: str | None = None) -> "Settings":
        data, cache = default_dirs()
        return cls(data_dir=data_dir or data, cache_dir=cache_dir or cache, token=token)


class Registry:
    """Known projects of this machine (title and storage location), without credentials."""

    def __init__(self, settings: Settings) -> None:
        self.path = os.path.join(settings.data_dir, "projects.json")

    def all(self) -> list[dict]:
        try:
            with open(self.path, encoding="utf-8") as fh:
                return json.load(fh)
        except (FileNotFoundError, ValueError):
            return []

    def remember(self, entry: dict) -> None:
        items = [e for e in self.all() if e.get("id") != entry["id"]]
        items.insert(0, entry)
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        self._write(items)

    def get(self, project_id: str) -> dict | None:
        return next((e for e in self.all() if e.get("id") == project_id), None)

    def forget(self, project_id: str) -> None:
        self._write([e for e in self.all() if e.get("id") != project_id])

    def _write(self, items: list) -> None:
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = f"{self.path}.{os.getpid()}.{threading.get_ident()}.tmp"   # atomic, even with concurrent requests
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(items, fh, ensure_ascii=False, indent=2)
        os.replace(tmp, self.path)


class Credentials:
    """Credentials for WebDAV projects, only on this machine: ``credentials.json`` in the data folder with
    permissions 0600. Never in the manifest, never in the project list, never in the browser. Recommended is an
    app password (in Nextcloud under Settings → Security), which can be revoked at any time."""

    def __init__(self, settings: Settings) -> None:
        self.path = os.path.join(settings.data_dir, "credentials.json")

    def _all(self) -> dict:
        try:
            with open(self.path, encoding="utf-8") as fh:
                return json.load(fh)
        except (FileNotFoundError, ValueError):
            return {}

    def get(self, location: str) -> dict:
        return self._all().get(location, {})

    def set(self, location: str, username: str, password: str) -> None:
        items = self._all()
        items[location] = {"username": username, "password": password}
        self._write(items)

    def forget(self, location: str) -> None:
        items = self._all()
        if items.pop(location, None) is not None:
            self._write(items)

    def _write(self, items: dict) -> None:
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = f"{self.path}.{os.getpid()}.{threading.get_ident()}.tmp"   # concurrent requests don't get in each other's way
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)   # readable only by the owner from the start
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(items, fh, indent=2)
        os.chmod(tmp, 0o600)
        os.replace(tmp, self.path)
