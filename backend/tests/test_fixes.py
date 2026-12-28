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
