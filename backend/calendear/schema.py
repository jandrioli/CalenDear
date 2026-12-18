"""Project format (manifest ``calendear.json``), schema version 1.

Photos are described strictly; the design state (pages, frames, calendar grid) belongs to the editor and
is carried along here as a JSON object, so that editor and service can evolve independently.
Credentials are never stored in the manifest.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, Field

SCHEMA_VERSION = 1
# Folder names in the project folder (always English, whatever the app's language)
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
PHOTO_DIR = "Photos"
NO_MONTH_DIR = "No month"
EXPORT_DIR = "Export"
MANIFEST = "calendear.json"
META_DIR = ".calendear"


def month_dir(month: int | None) -> str:
    """Folder of a month, e.g. ``Photos/03 March``; ``None`` is "no month"."""
    if month is None:
        return f"{PHOTO_DIR}/{NO_MONTH_DIR}"
    return f"{PHOTO_DIR}/{month + 1:02d} {MONTHS[month]}"


def folders() -> dict:
    """Folder names of a project, e.g. for display in the user interface."""
    return {"photos": PHOTO_DIR, "months": [f"{m + 1:02d} {n}" for m, n in enumerate(MONTHS)],
            "noMonth": NO_MONTH_DIR, "export": EXPORT_DIR}


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class Format(BaseModel):
    id: str = "sq297"
    widthMm: float = 297
    heightMm: float = 297
    bleedMm: float = 3


class Asset(BaseModel):
    id: str = Field(default_factory=lambda: "a_" + uuid.uuid4().hex[:12], pattern=r"^a_[0-9a-f]{12}$")
    path: str                                   # relative to the project folder
    month: int | None = Field(default=None, ge=0, le=11)            # None = no month
    suggestedMonth: int | None = Field(default=None, ge=0, le=11)   # from capture date or file name, only a suggestion
    contentHash: str = Field(pattern=r"^[0-9a-f]{64}$")   # SHA-256; ends up in cache paths
    size: int
    mtimeNs: int
    widthPx: int = 0
    heightPx: int = 0
    captureDate: str | None = None
    caption: str = ""
    rating: int = 0
    favorite: bool = False
    copyOf: str | None = None
    status: Literal["ok", "missing", "changed"] = "ok"
    excluded: bool = False                      # sorted out in the app; the file stays where it is
    added: str = Field(default_factory=now_iso)


class Manifest(BaseModel):
    schemaVersion: int = SCHEMA_VERSION
    id: str = Field(default_factory=lambda: "p_" + uuid.uuid4().hex[:12], pattern=r"^p_[0-9a-f]{12}$")   # name of the cache folder
    title: str = "Family Calendar"
    language: str = "en"                                   # calendar language of the project
    calendarYear: int
    sourceYear: int
    format: Format = Field(default_factory=Format)
    printerProfileId: str | None = None
    revision: int = 0
    updated: str = Field(default_factory=now_iso)
    assets: list[Asset] = Field(default_factory=list)
    editor: dict[str, Any] = Field(default_factory=dict)   # the editor's design state (doc, pages, …)

    def asset(self, asset_id: str) -> Asset | None:
        return next((a for a in self.assets if a.id == asset_id), None)
