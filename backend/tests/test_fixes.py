import io
import os

from PIL import Image

from conftest import photo_bytes, put


def test_identity_follows_content_when_a_name_is_reused(project, session):
    put(project.fs_root, "Photos/03 March/IMG_1.jpg", photo_bytes(color=(10, 20, 30)))
    old = project.scan(session).added[0]
    os.makedirs(os.path.join(project.fs_root, "Photos", "04 April"), exist_ok=True)
    os.replace(os.path.join(project.fs_root, "Photos", "03 March", "IMG_1.jpg"),
               os.path.join(project.fs_root, "Photos", "04 April", "IMG_1.jpg"))
    put(project.fs_root, "Photos/03 March/IMG_1.jpg", photo_bytes(color=(200, 20, 30)))
    report = project.scan(session)
    assert report.moved == [old] and len(report.added) == 1 and not report.missing
    assert project.load()[0].asset(old).path == "Photos/04 April/IMG_1.jpg"


def test_upload_restores_a_photo_deleted_outside_the_app(project, session):
    data = photo_bytes()
    a, _ = project.add_file(session, "a.jpg", data, 2)
    os.remove(os.path.join(project.fs_root, *a.path.split("/")))
    b, duplicate = project.add_file(session, "a.jpg", data, 2)
    assert b.id == a.id and not duplicate and project.storage.exists(b.path)


def test_path_of_a_missing_photo_is_not_reused(project, session):
    a, _ = project.add_file(session, "a.jpg", photo_bytes(color=(1, 2, 3)), 2)
    os.remove(os.path.join(project.fs_root, *a.path.split("/")))
    project.scan(session)
    b, _ = project.add_file(session, "a.jpg", photo_bytes(color=(200, 2, 3)), 2)
    assert b.path != a.path


def test_transparent_wide_gamut_photo_is_printed_over_the_background():
    from calendear import printing
    from iccgen import rgb_profile
    buf = io.BytesIO()
    Image.new("RGBA", (40, 40), (0, 0, 0, 0)).save(buf, "PNG", icc_profile=rgb_profile("Display P3"))
    spec = {"m": [1, 0, 0, 0, 1, 0], "photo": [40, 40], "bg": (255, 255, 255), "panels": [], "adjM": None, "adjL": None, "fx": ""}
    out, _, _ = printing.render_wide(buf.getvalue(), spec, (20, 20))
    assert min(out.getpixel((10, 10))) > 240


def test_cmyk_profile_is_not_attached_to_rgb_pixels():
    from calendear.media import browser_copy
    icc_dir = os.path.join(os.path.dirname(__file__), "..", "calendear", "icc")
    with open(os.path.join(icc_dir, "PSO_Uncoated_ISO12647_bas.icc"), "rb") as fh:
        profile = fh.read()
    buf = io.BytesIO()
    Image.new("CMYK", (16, 16), (0, 0, 0, 0)).save(buf, "JPEG", icc_profile=profile)
    with Image.open(io.BytesIO(browser_copy(buf.getvalue()))) as im:
        assert im.mode == "RGB" and "icc_profile" not in im.info and min(im.getpixel((8, 8))) > 200


def test_copied_project_folder_gets_its_own_id(tmp_path):
    import shutil
    from fastapi.testclient import TestClient
    from calendear.api import create_app
    from calendear.config import Settings
    c = TestClient(create_app(Settings(data_dir=str(tmp_path / "d"), cache_dir=str(tmp_path / "c"))), base_url="http://localhost")
    first = c.post("/api/projects", json={"path": str(tmp_path / "2027"), "calendarYear": 2027}).json()["id"]
    shutil.copytree(tmp_path / "2027", tmp_path / "2028")
    second = c.post("/api/projects/open", json={"path": str(tmp_path / "2028")}).json()["id"]
    assert second != first and len(c.get("/api/projects").json()) == 2


def test_upload_with_leading_dot_stays_visible(project, session):
    a, _ = project.add_file(session, ".trashed-1.jpg", photo_bytes(), 0)
    assert not project.scan(session).missing and project.storage.exists(a.path)


def test_credentials_given_in_the_address_are_remembered(tmp_path, dav):
    from fastapi.testclient import TestClient
    from calendear.api import create_app
    from calendear.config import Credentials, Settings
    from davserver import PASSWORD, USER
    s = Settings(data_dir=str(tmp_path / "d"), cache_dir=str(tmp_path / "c"))
    c = TestClient(create_app(s), base_url="http://localhost")
    url = dav.url(tmp_path.name + "-cred")
    r = c.post("/api/projects", json={"url": url.replace("://", f"://{USER}:{PASSWORD}@"), "calendarYear": 2027})
    assert r.status_code == 200
    assert Credentials(s).get(r.json()["storage"]["location"]) == {"username": USER, "password": PASSWORD}


def test_pdf_download_with_non_latin_name(tmp_path, monkeypatch):
    from test_robustness import locked, setup
    from calendear.storage.local import LocalStorage
    c, pid, _ = setup(tmp_path)
    c.post(f"/api/projects/{pid}/export", headers=locked(c, pid), files={"file": ("Łódź.pdf", b"%PDF-1.4 x", "application/pdf")})
    monkeypatch.setattr(LocalStorage, "local_path", lambda self, path: None)       # as with WebDAV
    r = c.get(f"/api/projects/{pid}/export/Łódź.pdf")
    assert r.status_code == 200 and "filename*=UTF-8''%C5%81" in r.headers["content-disposition"]


def test_old_font_directory_is_used_when_the_reply_is_not_json(tmp_path):
    from calendear import fonts
    cache = tmp_path / "fonts" / "google-catalog.json"
    cache.parent.mkdir()
    cache.write_text('[{"family": "Old"}]')
    os.utime(cache, (0, 0))
    assert fonts.catalog(str(tmp_path), fetch=lambda: "<html>portal</html>") == [{"family": "Old"}]
