"""Nur lesende Verbindung zu einer Immich-Instanz: Alben auflisten, Originale laden.

Adresse und API-Schlüssel liegen wie die WebDAV-Zugangsdaten in ``credentials.json`` im Datenordner (0600),
unter dem Eintrag ``immich`` (username = Adresse, password = Schlüssel). Sie gelten für alle Kalender dieser
Installation; ins Projekt und in den Browser gelangt der Schlüssel nie."""

import re
from uuid import UUID

import httpx
from fastapi import HTTPException

from .config import Credentials
from .i18n import _t

MAX_BYTES = 100 * 1024 * 1024
KEY = "immich"


def clean_origin(value: str) -> str:
    try:
        url = httpx.URL(value.strip())
        if (url.scheme == "https" and url.host and not url.userinfo and
                url.raw_path == b"/" and not url.fragment and url.netloc):
            return str(url.copy_with(port=None) if url.port == 443 else url).rstrip("/")
    except (httpx.InvalidURL, ValueError):
        pass
    raise HTTPException(400, _t("Bitte die HTTPS-Adresse der Immich-Instanz ohne Pfad eingeben."))


def connection(creds: Credentials) -> tuple[str, str] | None:
    data = creds.get(KEY)
    origin, key = data.get("username"), data.get("password")
    if not origin or not key or not isinstance(origin, str) or not isinstance(key, str):
        return None
    return clean_origin(origin), key


def save_connection(creds: Credentials, address: str, key: str) -> str:
    origin, key = clean_origin(address), key.strip()
    if not key:
        current = connection(creds)
        if not current or current[0] != origin:
            raise HTTPException(400, _t("Für diese Immich-Adresse bitte den passenden API-Schlüssel eingeben."))
        return origin
    if not key.isascii() or not key.isprintable() or any(c.isspace() for c in key):
        raise HTTPException(400, _t("Der Immich-API-Schlüssel enthält ungültige Zeichen."))
    try:
        creds.set(KEY, origin, key)
    except OSError as exc:
        raise HTTPException(503, _t("Die Immich-Verbindung konnte nicht gespeichert werden.")) from exc
    return origin


def client(creds: Credentials) -> httpx.Client:
    config = connection(creds)
    if not config:
        raise HTTPException(503, _t("Bitte unter Projekt → Immich-Verbindung die Verbindung einrichten."))
    origin, key = config
    return httpx.Client(base_url=origin, headers={"x-api-key": key}, timeout=30, follow_redirects=False)


def get_json(http: httpx.Client, path: str, **params):
    try:
        data = http.get(path, params=params or None).raise_for_status().json()
    except httpx.HTTPStatusError as exc:
        raise HTTPException(502, _t("Immich meldet HTTP {status}.", status=exc.response.status_code)) from exc
    except (httpx.RequestError, ValueError) as exc:
        raise HTTPException(502, _t("Immich ist nicht erreichbar oder antwortet ungültig.")) from exc
    return data


def metadata(http: httpx.Client, kind: str, id: UUID) -> dict:
    data = get_json(http, f"/api/{kind}/{id}")
    if not isinstance(data, dict):
        raise HTTPException(502, _t("Ungültige Immich-Antwort."))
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
            raise HTTPException(502, _t("Immich hat eine unvollständige Albumliste geliefert."))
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
                    raise HTTPException(413, _t("Das Immich-Original ist größer als 100 MiB."))
                data.extend(chunk)
            return bytes(data)
    except httpx.HTTPStatusError as exc:
        raise HTTPException(502, _t("Immich meldet HTTP {status}.", status=exc.response.status_code)) from exc
    except httpx.RequestError as exc:
        raise HTTPException(502, _t("Das Immich-Original konnte nicht geladen werden.")) from exc
