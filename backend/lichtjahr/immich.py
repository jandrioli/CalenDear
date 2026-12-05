"""Read-only connection to the Immich instance used by this prototype."""

import json
import os
import re
import stat
import tempfile
from pathlib import Path
from uuid import UUID

import httpx
from fastapi import HTTPException

MAX_BYTES = 100 * 1024 * 1024


def config_path() -> Path:
    return Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config") / "lichtjahr" / "immich.json"


def clean_origin(value: str) -> str:
    try:
        url = httpx.URL(value.strip())
        if (url.scheme == "https" and url.host and not url.userinfo and
                url.raw_path == b"/" and not url.fragment and url.netloc):
            return str(url.copy_with(port=None) if url.port == 443 else url).rstrip("/")
    except (httpx.InvalidURL, ValueError):
        pass
    raise HTTPException(400, "Bitte die HTTPS-Adresse der Immich-Instanz ohne Pfad eingeben.")


def connection() -> tuple[str, str] | None:
    try:
        with config_path().open(encoding="utf-8") as file:
            info = os.fstat(file.fileno())
            if not stat.S_ISREG(info.st_mode) or (os.name == "posix" and
                    (info.st_uid != os.getuid() or info.st_mode & 0o077)):
                raise HTTPException(503, "Die Immich-Konfiguration muss eine private Datei sein (chmod 600).")
            data = json.load(file)
        origin, key = data["origin"], data["key"]
        if not isinstance(key, str) or not key or not isinstance(origin, str):
            raise ValueError
        return clean_origin(origin), key
    except FileNotFoundError:
        return None
    except (OSError, ValueError, TypeError, KeyError) as exc:
        raise HTTPException(503, "Die Immich-Konfiguration konnte nicht gelesen werden.") from exc


def save_connection(address: str, key: str) -> str:
    origin, key = clean_origin(address), key.strip()
    if not key:
        current = connection()
        if not current or current[0] != origin:
            raise HTTPException(400, "Für diese Immich-Adresse bitte den passenden API-Schlüssel eingeben.")
        return origin
    if not key.isascii() or not key.isprintable() or any(c.isspace() for c in key):
        raise HTTPException(400, "Der Immich-API-Schlüssel enthält ungültige Zeichen.")
    path = config_path()
    tmp = None
    try:
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as file:
            tmp = Path(file.name)
            json.dump({"origin": origin, "key": key}, file)
        tmp.replace(path)
    except OSError as exc:
        raise HTTPException(503, "Die Immich-Konfiguration konnte nicht gespeichert werden.") from exc
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)
    return origin


def client() -> httpx.Client:
    config = connection()
    if not config:
        raise HTTPException(503, "Bitte unter Projekt → Immich-Verbindung die Verbindung einrichten.")
    origin, key = config
    return httpx.Client(base_url=origin, headers={"x-api-key": key}, timeout=30, follow_redirects=False)


def get_json(http: httpx.Client, path: str, **params):
    try:
        data = http.get(path, params=params or None).raise_for_status().json()
    except httpx.HTTPStatusError as exc:
        raise HTTPException(502, f"Immich meldet HTTP {exc.response.status_code}.") from exc
    except (httpx.RequestError, ValueError) as exc:
        raise HTTPException(502, "Immich ist nicht erreichbar oder antwortet ungültig.") from exc
    return data


def metadata(http: httpx.Client, kind: str, id: UUID) -> dict:
    data = get_json(http, f"/api/{kind}/{id}")
    if not isinstance(data, dict):
        raise HTTPException(502, "Ungültige Immich-Antwort.")
    return data


def album_images(http: httpx.Client, id: UUID) -> list[str]:
    album = metadata(http, "albums", id)
    assets = album.get("assets")
    if assets or assets == [] and album.get("assetCount", 0) == 0:
        return [a["id"] for a in assets if a.get("type") == "IMAGE"]
    # Recent Immich versions expose album members through the timeline API.
    buckets = get_json(http, "/api/timeline/buckets", albumId=str(id))
    ids = {}
    for bucket in buckets:
        data = get_json(http, "/api/timeline/bucket", albumId=str(id), timeBucket=bucket["timeBucket"])
        asset_ids, images = data.get("id", []), data.get("isImage", [])
        if len(asset_ids) != len(images):
            raise HTTPException(502, "Immich hat eine unvollständige Albumliste geliefert.")
        ids.update((asset_id, None) for asset_id, is_image in zip(asset_ids, images) if is_image)
    return list(ids)


def capture_month(asset: dict) -> int | None:
    match = re.match(r"^\d{4}-(0[1-9]|1[0-2])-\d{2}", str(asset.get("localDateTime", "")))
    return int(match[1]) - 1 if match else None


def original(http: httpx.Client, id: UUID) -> bytes:
    try:
        with http.stream("GET", f"/api/assets/{id}/original") as response:
            response.raise_for_status()
            data = bytearray()
            for chunk in response.iter_bytes(chunk_size=65536):
                if len(data) + len(chunk) > MAX_BYTES:
                    raise HTTPException(413, "Das Immich-Original ist größer als 100 MiB.")
                data.extend(chunk)
            return bytes(data)
    except httpx.HTTPStatusError as exc:
        raise HTTPException(502, f"Immich meldet HTTP {exc.response.status_code}.") from exc
    except httpx.RequestError as exc:
        raise HTTPException(502, "Das Immich-Original konnte nicht geladen werden.") from exc
