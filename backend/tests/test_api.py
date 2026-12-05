import json
import os

import pytest
from fastapi.testclient import TestClient

from conftest import photo_bytes, put
from lichtjahr.api import create_app
from lichtjahr.config import Credentials, Settings


def client(tmp_path, token=None):
    s = Settings(data_dir=str(tmp_path / "data"), cache_dir=str(tmp_path / "cache"), token=token)
    return TestClient(create_app(s), base_url="http://localhost")


def test_full_flow(tmp_path):
    c = client(tmp_path)
    root = tmp_path / "Kalender 2027"
    r = c.post("/api/projects", json={"path": str(root), "calendarYear": 2027, "title": "Unser Jahr", "language": "de"})
    assert r.status_code == 200, r.text
    pid = r.json()["id"]
    assert c.get("/api/projects").json()[0]["id"] == pid

    # ohne Sperre darf nichts geändert werden
    assert c.post(f"/api/projects/{pid}/scan").status_code == 423
    lock = c.post(f"/api/projects/{pid}/lock", json={"holder": "Anna"}).json()
    sid = lock["session"]
    H = {"X-Lichtjahr-Session": sid}

    # zweiter Client sieht, wer bearbeitet
    other = c.post(f"/api/projects/{pid}/lock", json={"holder": "Bernd"}, headers={"X-Lichtjahr-Session": "zweiter"})
    assert other.status_code == 423 and other.json()["lock"]["holder"] == "Anna"

    put(str(root), "Fotos/02 Februar/schnee.jpg", photo_bytes())
    rep = c.post(f"/api/projects/{pid}/scan", headers=H).json()
    assert len(rep["added"]) == 1
    up = c.post(f"/api/projects/{pid}/assets", headers=H, data={"month": "6"},
                files={"file": ("see.jpg", photo_bytes(color=(0, 90, 200)), "image/jpeg")})
    assert up.status_code == 200 and up.json()["path"] == "Fotos/07 Juli/see.jpg"
    assets = c.get(f"/api/projects/{pid}/assets").json()
    assert len(assets) == 2
    t = c.get(f"/api/projects/{pid}/assets/{assets[0]['id']}/thumb?size=120")
    assert t.status_code == 200 and t.headers["content-type"] == "image/jpeg"
    mv = c.post(f"/api/projects/{pid}/assets/{assets[0]['id']}/move", headers=H, json={"month": 0})
    assert mv.json()["path"].startswith("Fotos/01 Januar/")

    # Gestaltungsstand speichern; veralteter Stand wird abgewiesen statt überschrieben
    rev = c.get(f"/api/projects/{pid}/manifest").json()["revision"]
    ok = c.patch(f"/api/projects/{pid}/editor", headers={**H, "If-Match": str(rev)}, json={"doc": {"gap": 3}})
    assert ok.status_code == 200 and ok.json()["revision"] == rev + 1
    stale = c.patch(f"/api/projects/{pid}/editor", headers={**H, "If-Match": str(rev)}, json={"doc": {"gap": 5}})
    assert stale.status_code == 409 and stale.json()["revision"] == rev + 1
    assert c.get(f"/api/projects/{pid}/manifest").json()["editor"] == {"doc": {"gap": 3}}

    assert c.delete(f"/api/projects/{pid}/lock", headers=H).status_code == 200
    assert c.get(f"/api/projects/{pid}/lock").json()["lock"] is None


def test_open_existing_folder_and_token(tmp_path):
    c = client(tmp_path)
    root = tmp_path / "Projekt"
    pid = c.post("/api/projects", json={"path": str(root), "calendarYear": 2028}).json()["id"]
    c2 = client(tmp_path / "anderer-rechner", token="geheim")
    assert c2.post("/api/projects/open", json={"path": str(root)}).status_code == 401
    r = c2.post("/api/projects/open", json={"path": str(root)}, headers={"Authorization": "Bearer geheim"})
    assert r.status_code == 200 and r.json()["id"] == pid and r.json()["sourceYear"] == 2027
    assert c2.get("/api/health").status_code == 200
    # Zweite Person legt „neu“ an, wo schon ein Projekt liegt: 409 statt eines allgemeinen Fehlers, nichts überschrieben
    c3 = client(tmp_path / "mitstreiterin")
    dup = c3.post("/api/projects", json={"path": str(root), "calendarYear": 2030})
    assert dup.status_code == 409
    assert c3.post("/api/projects/open", json={"path": str(root)}).json()["calendarYear"] == 2028


def test_foreign_host_is_rejected_without_token(tmp_path):
    c = client(tmp_path)
    assert c.get("/api/projects").status_code == 200
    assert c.get("/api/projects", headers={"Host": "127.0.0.1:8470"}).status_code == 200
    assert c.get("/api/projects", headers={"Host": "[::1]:8470"}).status_code == 200
    assert c.get("/api/projects", headers={"Host": "boese.example:8470"}).status_code == 403
    t = client(tmp_path / "netz", token="geheim")                 # mit Schlüssel: jeder Hostname, aber nur mit Schlüssel
    assert t.get("/api/projects", headers={"Host": "192.168.1.20:8470", "Authorization": "Bearer geheim"}).status_code == 200


def test_save_export_upload_duplicate_and_draft(tmp_path):
    c = client(tmp_path)
    root = tmp_path / "K"
    pid = c.post("/api/projects", json={"path": str(root), "calendarYear": 2027}).json()["id"]
    H = {"X-Lichtjahr-Session": c.post(f"/api/projects/{pid}/lock", json={}).json()["session"]}
    f = {"file": ("see.jpg", photo_bytes(), "image/jpeg")}
    a = c.post(f"/api/projects/{pid}/assets", headers=H, data={"month": "6"}, files=f).json()
    again = c.post(f"/api/projects/{pid}/assets", headers=H, data={"month": "1"}, files={"file": ("see.jpg", photo_bytes(), "image/jpeg")}).json()
    assert a["duplicate"] is False and again["duplicate"] is True and again["id"] == a["id"]

    r = c.post(f"/api/projects/{pid}/save", headers=H, json={"editor": {"v": 1, "doc": {"year": 2027}}, "calendarYear": 2027,
                                                               "assets": {a["id"]: {"caption": "Am See", "excluded": True}}})
    assert r.status_code == 200, r.text
    man = c.get(f"/api/projects/{pid}/manifest").json()
    assert man["editor"]["v"] == 1 and man["assets"][0]["caption"] == "Am See" and man["assets"][0]["excluded"] is True
    assert c.post(f"/api/projects/{pid}/save", json={"editor": {}}).status_code == 423          # ohne Sperre

    e = c.post(f"/api/projects/{pid}/export", headers=H, files={"file": ("Kalender-2027.pdf", b"%PDF-1.6", "application/pdf")})
    assert e.json()["path"] == "Export/Kalender-2027.pdf" and (root / "Export" / "Kalender-2027.pdf").read_bytes() == b"%PDF-1.6"

    assert c.get(f"/api/projects/{pid}/draft").status_code == 204
    c.put(f"/api/projects/{pid}/draft", json={"savedAt": "2027-01-01T10:00:00Z", "editor": {}})
    assert c.get(f"/api/projects/{pid}/draft").json()["savedAt"].startswith("2027")
    c.delete(f"/api/projects/{pid}/draft")
    assert c.get(f"/api/projects/{pid}/draft").status_code == 204


def test_serve_with_path_registers_project(tmp_path, monkeypatch, capsys):
    from lichtjahr import cli

    root = tmp_path / "Kalender"
    base = ["--data-dir", str(tmp_path / "d"), "--cache-dir", str(tmp_path / "c")]
    with pytest.raises(SystemExit):
        cli.main([*base, "init", str(root), "--year", "2027"])
    monkeypatch.setattr(cli, "_run_server", lambda app, sock, browser_url: None)
    import socket
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    with pytest.raises(SystemExit) as ex:
        cli.main([*base, "serve", "--no-browser", "--port", str(port), str(root)])
    assert ex.value.code == 0
    ids = [e["id"] for e in json.loads((tmp_path / "d" / "projects.json").read_text())]
    assert len(ids) == 1 and f"?projekt={ids[0]}" in capsys.readouterr().out
    with pytest.raises(SystemExit) as ex:
        cli.main([*base, "serve", str(tmp_path / "leer")])
    assert ex.value.code == 1


def test_languages_messages_and_folder_names(tmp_path):
    c = client(tmp_path)
    en = c.post("/api/projects", json={"path": str(tmp_path / "Calendar"), "calendarYear": 2027})
    assert en.status_code == 200 and en.json()["title"] == "Family Calendar" and en.json()["language"] == "en"
    assert (tmp_path / "Calendar" / "Photos" / "03 March").is_dir() and (tmp_path / "Calendar" / "Photos" / "No month").is_dir()
    assert en.json()["storage"]["folders"]["months"][11] == "12 December"
    de = c.post("/api/projects", json={"path": str(tmp_path / "Kalender")}, headers={"Accept-Language": "de-DE,de;q=0.9"})
    assert de.status_code == 422                                       # Kalenderjahr fehlt
    de = c.post("/api/projects", json={"path": str(tmp_path / "Kalender"), "calendarYear": 2027}, headers={"Accept-Language": "de-DE,de;q=0.9"})
    assert de.json()["title"] == "Familienkalender" and (tmp_path / "Kalender" / "Fotos" / "03 März").is_dir()
    pid = en.json()["id"]
    H = {"X-Lichtjahr-Session": c.post(f"/api/projects/{pid}/lock", json={}).json()["session"]}
    put(str(tmp_path / "Calendar"), "Photos/02 February/snow.jpg", photo_bytes())
    assert len(c.post(f"/api/projects/{pid}/scan", headers=H).json()["added"]) == 1
    a = c.get(f"/api/projects/{pid}/assets").json()[0]
    assert a["month"] == 1
    moved = c.post(f"/api/projects/{pid}/assets/{a['id']}/move", headers=H, json={"month": None}).json()
    assert moved["path"] == "Photos/No month/snow.jpg"
    msg = lambda lang: c.get("/api/projects/gibtsnicht", headers={"Accept-Language": lang}).json()["detail"]
    assert msg("en-US") == "Unknown project. Please add it via “Open project”."
    assert msg("de") == "Projekt unbekannt. Bitte über „Projekt öffnen“ hinzufügen."
    assert c.post(f"/api/projects/{pid}/scan").json()["detail"] == "Acquire the editing lock before making changes."


@pytest.mark.parametrize("timeline", [False, True])
def test_immich_album_and_original_import(tmp_path, monkeypatch, timeline):
    import httpx
    from lichtjahr import immich

    aid = "12345678-1234-4234-8234-123456789abc"
    album = "12345678-1234-4234-8234-123456789abd"
    original = photo_bytes()
    asset = {"id": aid, "type": "IMAGE", "originalFileName": "see.jpg", "localDateTime": "2026-07-12T02:00:00Z"}
    requests = []

    def reply(request):
        requests.append(request.url.path)
        assert request.url.host == "immich.example.org"
        assert request.headers["x-api-key"] == "test-key"
        if request.url.path == f"/api/albums/{album}":
            return httpx.Response(200, json={"assetCount": 2} if timeline else
                                  {"assets": [asset, {"id": album, "type": "VIDEO"}]})
        if request.url.path == "/api/timeline/buckets":
            assert request.url.params["albumId"] == album
            return httpx.Response(200, json=[{"timeBucket": "2026-01-01", "count": 2}])
        if request.url.path == "/api/timeline/bucket":
            assert request.url.params["albumId"] == album
            assert request.url.params["timeBucket"] == "2026-01-01"
            return httpx.Response(200, json={"id": [aid, album], "isImage": [True, False]})
        if request.url.path == f"/api/assets/{aid}":
            return httpx.Response(200, json=asset)
        assert request.url.path == f"/api/assets/{aid}/original"
        return httpx.Response(200, content=original)

    c = client(tmp_path)
    root = tmp_path / "Kalender"
    pid = c.post("/api/projects", json={"path": str(root), "calendarYear": 2027, "language": "de"}).json()["id"]
    base = f"/api/projects/{pid}/immich"
    assert c.post(f"{base}/albums/{album}").status_code == 423
    headers = {"X-Lichtjahr-Session": c.post(f"/api/projects/{pid}/lock", json={}).json()["session"]}
    assert c.post(f"{base}/albums/{album}", headers=headers).status_code == 503
    monkeypatch.setattr(immich, "client", lambda creds: httpx.Client(
        base_url="https://immich.example.org", headers={"x-api-key": "test-key"}, transport=httpx.MockTransport(reply)))
    assert c.post(f"{base}/albums/{album}", headers=headers).json() == {"assets": [aid]}
    r = c.post(f"{base}/assets/{aid}", json={"month": None}, headers=headers)
    assert r.status_code == 200 and r.json()["month"] == 6
    assert (root / "Fotos/07 Juli/see.jpg").read_bytes() == original
    duplicate = c.post(f"{base}/assets/{aid}", json={"month": 0}, headers=headers).json()
    assert duplicate["duplicate"] and duplicate["id"] == r.json()["id"]
    assert requests.count(f"/api/assets/{aid}/original") == 2


def test_immich_connection(tmp_path, monkeypatch):
    from lichtjahr import immich

    c = client(tmp_path)
    path = "/api/immich/connection"
    assert c.get(path).json() == {"origin": None, "editable": True}
    for invalid in ("http://immich.example.org", "https://someone@immich.example.org",
                    "https://immich.example.org/photos", "https://immich.example.org/?q=1"):
        assert c.put(path, json={"origin": invalid, "key": "test-key"}).status_code == 400
    origin = "https://immich.example.org"
    assert c.put(path, json={"origin": origin + "/", "key": "test-key"}).json() == {"origin": origin}
    assert c.get(path).json() == {"origin": origin, "editable": True}
    creds = Credentials(Settings(data_dir=str(tmp_path / "data"), cache_dir=str(tmp_path / "cache")))
    with immich.client(creds) as http:
        assert http.base_url.host == "immich.example.org"
        assert http.headers["x-api-key"] == "test-key"
        assert not http.follow_redirects
    assert c.put(path, json={"origin": origin}).status_code == 200
    assert c.put(path, json={"origin": "https://other.example.org"}).status_code == 400
    assert c.put(path, json={"origin": origin, "key": "other"}, headers={"Origin": "https://other.example.org"}).status_code == 403
    assert immich.connection(creds) == (origin, "test-key")
    if os.name == "posix":                                    # zusammen mit den WebDAV-Zugangsdaten, nur für den Besitzer
        assert os.stat(creds.path).st_mode & 0o777 == 0o600
    remote = client(tmp_path / "lan", token="secret")
    assert remote.put(path, json={"origin": origin, "key": "other"}, headers={"Authorization": "Bearer secret"}).status_code == 403
