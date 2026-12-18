import json
import os
import stat
import threading
import time

import pytest
from fastapi.testclient import TestClient

from conftest import photo_bytes, put
from davserver import PASSWORD, USER
from calendear.api import create_app
from calendear.config import Settings
from calendear.lock import Locked, LockLost, ProjectLock
from calendear.storage import AlreadyExists, Conflict, NotFound, StorageError
from calendear.storage.webdav import WebDavStorage


@pytest.fixture
def store(dav, tmp_path):
    s = WebDavStorage(dav.url(f"{tmp_path.name}-store"), USER, PASSWORD)
    s.check()
    return s


def test_atomic_primitives(store):
    etag = store.create_exclusive("a/b.json", b"1")                 # creates folder a/ itself
    with pytest.raises(AlreadyExists):
        store.create_exclusive("a/b.json", b"2")
    etag2 = store.replace("a/b.json", b"2", if_match=etag)
    with pytest.raises(Conflict):
        store.replace("a/b.json", b"3", if_match=etag)             # stale version
    assert store.read("a/b.json") == (b"2", etag2)
    with pytest.raises(Conflict):
        store.delete("a/b.json", if_match=etag)
    store.delete("a/b.json", if_match=etag2)
    with pytest.raises(NotFound):
        store.read("a/b.json")


def test_move_copy_walk_and_non_ascii_names(store):
    store.write("Photos/03 March/Crème brûlée.jpg", b"DATA")
    store.write("Photos/04 April/Crème brûlée.jpg", b"OTHER")
    with pytest.raises(AlreadyExists):
        store.move("Photos/03 March/Crème brûlée.jpg", "Photos/04 April/Crème brûlée.jpg")   # never overwrite
    store.copy("Photos/03 March/Crème brûlée.jpg", "Photos/05 May/Copy.jpg")
    store.move("Photos/03 March/Crème brûlée.jpg", "Photos/No month/x.jpg")
    assert not store.exists("Photos/03 March/Crème brûlée.jpg")
    assert store.read("Photos/No month/x.jpg")[0] == b"DATA" and store.read("Photos/05 May/Copy.jpg")[0] == b"DATA"
    files = sorted(e.path for e in store.walk("Photos") if not e.is_dir)
    assert files == ["Photos/04 April/Crème brûlée.jpg", "Photos/05 May/Copy.jpg", "Photos/No month/x.jpg"]
    st = store.stat("Photos/05 May/Copy.jpg")
    assert st.size == 4 and st.mtime_ns > 0
    with store.open_read("Photos/04 April/Crème brûlée.jpg") as fh:
        assert fh.read() == b"OTHER"
    with pytest.raises(StorageError):
        store.read("../other-folder/secret.txt")


def test_login_https_and_display(dav, tmp_path):
    with pytest.raises(StorageError, match="(?i)app"):
        WebDavStorage(dav.url("x"), USER, "falsch").check()
    with pytest.raises(StorageError):
        WebDavStorage("http://cloud.example.org/remote.php/dav/files/anna/K")          # password in clear text over the network
    WebDavStorage("http://192.168.1.5/remote.php/dav/files/anna/K")                    # fine on the local network
    s = WebDavStorage("https://cloud.example.org/remote.php/dav/files/anna/Calendar%202027/")
    assert s.display() == "cloud.example.org · Calendar 2027"


def test_lock_between_two_devices(dav, tmp_path):
    url = dav.url(f"{tmp_path.name}-lock")
    a, b = WebDavStorage(url, USER, PASSWORD), WebDavStorage(url, USER, PASSWORD)
    a.check()
    la, lb = ProjectLock(a, lease=1.0), ProjectLock(b, lease=1.0)   # WebDAV knows modification times only to the second
    la.acquire("laptop", "Anna")
    with pytest.raises(Locked) as e:
        lb.acquire("handy", "Bernd")
    assert e.value.info.holder == "Anna"
    la.heartbeat("laptop")
    time.sleep(2.5)
    lb.acquire("handy", "Bernd")                                      # expired: controlled takeover
    with pytest.raises(LockLost):
        la.heartbeat("laptop")


@pytest.mark.parametrize("round_", range(5))
def test_concurrent_acquire_over_webdav_has_one_winner(dav, tmp_path, round_):
    url = dav.url(f"{tmp_path.name}-race")
    WebDavStorage(url, USER, PASSWORD).check()
    winners, start = [], time.time() + 0.2

    def attempt(sid):
        lock = ProjectLock(WebDavStorage(url, USER, PASSWORD))
        while time.time() < start:
            pass
        try:
            lock.acquire(sid, sid)
            winners.append(sid)
        except Locked:
            pass

    threads = [threading.Thread(target=attempt, args=(f"s{i}",)) for i in range(6)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(20)
    assert len(winners) == 1


def test_api_webdav_project_keeps_password_out_of_project(dav, tmp_path):
    settings = Settings(data_dir=str(tmp_path / "d"), cache_dir=str(tmp_path / "c"))
    c = TestClient(create_app(settings), base_url="http://localhost")
    url = dav.url(f"{tmp_path.name}-api")
    bad = c.post("/api/projects", json={"url": url, "username": USER, "password": "falsch", "calendarYear": 2027})
    assert bad.status_code == 400 and "app" in bad.json()["detail"].lower()
    r = c.post("/api/projects", json={"url": url, "username": USER, "password": PASSWORD, "calendarYear": 2027})
    assert r.status_code == 200, r.text
    s = r.json()
    pid = s["id"]
    assert s["storage"]["kind"] == "webdav" and s["storage"]["folders"]["photos"] == "Photos"
    folder = os.path.join(dav.root, f"{tmp_path.name}-api")
    assert os.path.isdir(os.path.join(folder, "Photos", "03 March"))
    # the password is only in credentials.json (0600), not in the project list, manifest or responses
    cred = os.path.join(settings.data_dir, "credentials.json")
    assert PASSWORD in open(cred).read()
    if os.name == "posix":                                              # such file permissions exist only on Unix
        assert stat.S_IMODE(os.stat(cred).st_mode) == 0o600
    assert PASSWORD not in open(os.path.join(settings.data_dir, "projects.json")).read()
    assert PASSWORD not in open(os.path.join(folder, "calendear.json")).read()
    assert PASSWORD not in c.get("/api/projects").text + c.get(f"/api/projects/{pid}").text
    # service restart: the project opens with the stored credentials
    c2 = TestClient(create_app(settings), base_url="http://localhost")
    H = {"X-CalenDear-Session": c2.post(f"/api/projects/{pid}/lock", json={}).json()["session"]}
    put(folder, "Photos/02 Februaryy/snow.jpg", photo_bytes())
    assert len(c2.post(f"/api/projects/{pid}/scan", headers=H).json()["added"]) == 1
    up = c2.post(f"/api/projects/{pid}/assets", headers=H, data={"month": "6"}, files={"file": ("lake.jpg", photo_bytes(color=(0, 90, 200)), "image/jpeg")})
    assert up.json()["path"] == "Photos/07 July/lake.jpg" and os.path.exists(os.path.join(folder, "Photos", "07 July", "lake.jpg"))
    aid = up.json()["id"]
    assert c2.get(f"/api/projects/{pid}/assets/{aid}/thumb?size=120").headers["content-type"] == "image/jpeg"
    assert c2.get(f"/api/projects/{pid}/assets/{aid}/original").content[:2] == b"\xff\xd8"
    e = c2.post(f"/api/projects/{pid}/export", headers=H, files={"file": ("Calendar.pdf", b"%PDF-1.6", "application/pdf")})
    assert e.json()["path"] == "Export/Calendar.pdf" and open(os.path.join(folder, "Export", "Calendar.pdf"), "rb").read() == b"%PDF-1.6"
    c2.delete(f"/api/projects/{pid}/lock", headers=H)
    # forgetting also removes the credentials
    c2.delete(f"/api/projects/{pid}")
    assert url.rstrip("/") + "/" not in json.load(open(cred))


def test_server_lock_423_is_retried_then_explained(monkeypatch):
    import httpx
    from calendear.storage.webdav import ServerLocked
    calls = []

    def handler(request):
        calls.append(request.method)
        if len(calls) <= 2:                                         # Nextcloud keeps the file locked briefly
            return httpx.Response(423)
        return httpx.Response(201, headers={"ETag": '"e1"'})
    s = WebDavStorage("https://cloud.example.org/remote.php/dav/files/anna/K", USER, PASSWORD, transport=httpx.MockTransport(handler))
    monkeypatch.setattr(WebDavStorage, "RETRY_LOCKED", (0, 0, 0))
    assert s.create_exclusive(".calendear/lock.json", b"{}") == '"e1"' and calls == ["PUT"] * 3
    stuck = WebDavStorage("https://cloud.example.org/remote.php/dav/files/anna/K", USER, PASSWORD,
                          transport=httpx.MockTransport(lambda r: httpx.Response(423)))
    with pytest.raises(ServerLocked, match="423"):
        stuck.replace(".calendear/lock.json", b"{}", if_match='"e0"')


def test_reads_retry_once_when_the_connection_drops(monkeypatch):
    """If the server (or a proxy in front of it) drops the connection, a read request is retried once,
    a write request never: one cannot know whether it arrived."""
    import httpx
    monkeypatch.setattr(time, "sleep", lambda s: None)
    calls = []

    def handler(request):
        calls.append(request.method)
        if len(calls) == 1:
            raise httpx.ReadError("connection reset", request=request)
        return httpx.Response(207, content=b'<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"/>')
    s = WebDavStorage("https://cloud.example.org/remote.php/dav/files/anna/K", USER, PASSWORD, transport=httpx.MockTransport(handler))
    s.check()
    assert calls == ["PROPFIND", "PROPFIND"]

    calls.clear()

    def reset_put(request):
        calls.append(request.method)
        raise httpx.ReadError("connection reset", request=request)
    w = WebDavStorage("https://cloud.example.org/remote.php/dav/files/anna/K", USER, PASSWORD, transport=httpx.MockTransport(reset_put))
    with pytest.raises(StorageError):
        w.create_exclusive("a.json", b"1")
    assert calls == ["PUT"]


def test_lock_age_comes_from_the_server_clock(store):
    """Over WebDAV the lock measures age with the server's clock (Last-Modified against Date)."""
    import json as _json
    store.makedirs(".calendear")
    t = time.time() - 900                    # timestamp from a clock that is 15 minutes slow
    store.write(".calendear/lock.json", _json.dumps({"session": "a", "holder": "Anna", "device": "pc", "created": t,
                                                     "heartbeat": t, "expires": t + 120}).encode())
    assert store.age(".calendear/lock.json") < 5
    with pytest.raises(Locked):
        ProjectLock(store).acquire("b", "Bernd")
    with pytest.raises(NotFound):
        store.age(".calendear/gibtsnicht.json")


def test_version_changes_with_every_write(store):
    """The stamp for "was it saved?" comes from the server (ETag) and changes even at the same size."""
    store.write("x.json", b"aaaa")
    v1 = store.version("x.json")
    assert store.version("x.json") == v1
    store.write("x.json", b"bbbb")
    assert store.version("x.json") != v1
    with pytest.raises(NotFound):
        store.version("gibtsnicht.json")
