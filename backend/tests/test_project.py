import os

import pytest
from PIL import Image

from conftest import photo_bytes, put
from calendear.lock import LockLost
from calendear.project import Project, ProjectError, RevisionConflict
from calendear.schema import MONTHS, month_dir


def test_new_project_has_empty_month_folders(project):
    root = project.fs_root
    for m in range(12):
        assert os.path.isdir(os.path.join(root, *month_dir(m).split("/")))
    assert os.path.isdir(os.path.join(root, "Photos", "No month"))
    man, _ = project.load()
    assert man.calendarYear == 2027 and man.sourceYear == 2026 and man.assets == []
    with pytest.raises(ProjectError):
        Project.create(project.storage, "", title="x", calendar_year=2027, source_year=2026)


def test_scan_assigns_months_by_folder_and_suggests_from_exif(project, session):
    root = project.fs_root
    put(root, "Photos/03 March/a.jpg", photo_bytes(date="2026:09:01 10:00:00"))
    put(root, "Photos/2026-07 Holiday/b.jpg", photo_bytes())
    put(root, "Photos/No month/c.jpg", photo_bytes(date="2026:11:04 10:00:00"))
    put(root, "Photos/IMG_20260814_101500.jpg", photo_bytes())
    put(root, "Photos/note.txt", b"not an image file")
    rep = project.scan(session)
    assert len(rep.added) == 4
    man, _ = project.load()
    by = {os.path.basename(a.path): a for a in man.assets}
    assert by["a.jpg"].month == 2 and by["a.jpg"].suggestedMonth == 8      # folder wins, EXIF is a suggestion
    assert by["b.jpg"].month == 6
    assert by["c.jpg"].month is None and by["c.jpg"].suggestedMonth == 10
    assert by["IMG_20260814_101500.jpg"].month is None and by["IMG_20260814_101500.jpg"].suggestedMonth == 7


def test_rescan_detects_new_moved_changed_missing(project, session):
    root = project.fs_root
    put(root, "Photos/01 January/a.jpg", photo_bytes(color=(1, 2, 3)))
    put(root, "Photos/01 January/b.jpg", photo_bytes(color=(4, 5, 6)))
    put(root, "Photos/01 January/c.jpg", photo_bytes(color=(7, 8, 9)))
    project.scan(session)
    ids = {os.path.basename(a.path): a.id for a in project.load()[0].assets}
    # outside the app: move, change, delete, add
    os.rename(os.path.join(root, "Photos/01 January/a.jpg"), os.path.join(root, "Photos/05 May/a.jpg"))
    put(root, "Photos/01 January/b.jpg", photo_bytes(color=(200, 0, 0), w=700))
    os.unlink(os.path.join(root, "Photos/01 January/c.jpg"))
    put(root, "Photos/02 February/d.jpg", photo_bytes(color=(9, 9, 9)))
    rep = project.scan(session)
    assert rep.moved == [ids["a.jpg"]] and rep.changed == [ids["b.jpg"]] and rep.missing == [ids["c.jpg"]] and len(rep.added) == 1
    man, _ = project.load()
    a = man.asset(ids["a.jpg"])
    assert a.month == 4 and a.path == "Photos/05 May/a.jpg"                  # same ID, new month
    assert man.asset(ids["c.jpg"]).status == "missing"                      # selection stays, absence is reported


def test_saving_needs_lock_and_current_revision(project, session):
    man, _ = project.load()
    man.title = "Neu"
    saved = project.save(man, session=session, expected_revision=0)
    assert saved.revision == 1
    stale, _ = project.load()
    stale.revision = 0
    with pytest.raises(RevisionConflict):
        project.save(stale, session=session, expected_revision=0)
    with pytest.raises(LockLost):
        project.save(project.load()[0], session="other", expected_revision=1)


def test_move_to_month_keeps_bytes_and_avoids_collisions(project, session):
    root = project.fs_root
    data = photo_bytes(color=(10, 20, 30))
    put(root, "Photos/01 January/photo.jpg", data)
    put(root, "Photos/03 March/photo.jpg", photo_bytes(color=(99, 99, 99)))
    project.scan(session)
    a = next(x for x in project.load()[0].assets if x.path.startswith("Photos/01"))
    moved = project.move_to_month(session, a.id, 2)
    assert moved.path == "Photos/03 March/photo (2).jpg" and moved.month == 2
    with open(os.path.join(root, "Photos", "03 March", "photo (2).jpg"), "rb") as fh:
        assert fh.read() == data                                            # byte for byte
    assert len([x for x in project.load()[0].assets if x.month == 2]) == 2


def test_interrupted_move_is_completed_on_recovery(project, session, monkeypatch):
    root = project.fs_root
    put(root, "Photos/01 January/x.jpg", photo_bytes())
    project.scan(session)
    a = project.load()[0].assets[0]

    def crash(*args, **kwargs):
        raise RuntimeError("Stromausfall")
    monkeypatch.setattr(project, "_apply_move", crash)
    with pytest.raises(RuntimeError):
        project.move_to_month(session, a.id, 6)
    assert project.load()[0].asset(a.id).path == "Photos/01 January/x.jpg"    # manifest still old, file already new
    monkeypatch.undo()
    notes = project.recover(session)
    assert notes and project.load()[0].asset(a.id).path == "Photos/07 July/x.jpg"
    assert project.recover(session) == []                                   # only once


def test_explicit_copy_gets_own_id(project, session):
    put(project.fs_root, "Photos/01 January/x.jpg", photo_bytes())
    project.scan(session)
    a = project.load()[0].assets[0]
    c = project.copy_to_month(session, a.id, 11)
    assert c.id != a.id and c.copyOf == a.id and c.month == 11 and c.contentHash == a.contentHash


def test_upload_never_overwrites_and_rejects_unknown_types(project, session):
    a1, _ = project.add_file(session, "holiday.jpg", photo_bytes(), 6)
    a2, _ = project.add_file(session, "holiday.jpg", photo_bytes(color=(1, 1, 1)), 6)
    assert a1.path == "Photos/07 July/holiday.jpg" and a2.path == "Photos/07 July/holiday (2).jpg"
    with pytest.raises(ProjectError):
        project.add_file(session, "liste.pdf", b"%PDF", 1)


def test_upload_of_same_photo_creates_no_second_file(project, session):
    a1, dup1 = project.add_file(session, "lake.jpg", photo_bytes(), 6)
    project.save_state(session, {}, assets={a1.id: {"excluded": True}})
    a2, dup2 = project.add_file(session, "lake-copy.jpg", photo_bytes(), 2)     # same bytes
    assert not dup1 and dup2 and a2.id == a1.id and not a2.excluded            # included again
    assert len(project.load()[0].assets) == 1
    assert not os.path.exists(os.path.join(project.fs_root, "Photos", "03 March", "lake-copy.jpg"))


def test_save_state_applies_editor_and_photo_metadata_in_one_revision(project, session):
    a, _ = project.add_file(session, "lake.jpg", photo_bytes(), 6)
    rev = project.load()[0].revision
    project.save_state(session, {"doc": {"year": 2028}}, calendar_year=2028, format={"id": "a3l", "widthMm": 420, "heightMm": 297, "evil": 1},
                       assets={a.id: {"caption": "At the lake", "favorite": True, "path": "/etc/passwd", "excluded": "yes"}, "doesnotexist": {"caption": "x"}})
    man = project.load()[0]
    b = man.asset(a.id)
    assert man.revision == rev + 1 and man.editor == {"doc": {"year": 2028}} and man.calendarYear == 2028
    assert man.format.id == "a3l" and man.format.widthMm == 420
    assert b.caption == "At the lake" and b.favorite and b.path == a.path and b.excluded is False   # only allowed fields and types
    assert project.summary()["photos"] == 1
    project.save_state(session, man.editor, assets={a.id: {"excluded": True}})
    assert project.summary()["photos"] == 0 and project.summary()["perMonth"]["July"] == 0


def test_export_lands_in_export_folder_and_replaces_the_draft(project, session):
    assert project.save_export(session, "../../Calendar.pdf", b"%PDF-1") == "Export/Calendar.pdf"
    project.save_export(session, "Calendar.pdf", b"%PDF-2")
    with open(os.path.join(project.fs_root, "Export", "Calendar.pdf"), "rb") as fh:
        assert fh.read() == b"%PDF-2"
    with pytest.raises(ProjectError):
        project.save_export(session, "skript.sh", b"#!")
    with pytest.raises(LockLost):
        project.save_export("other", "Calendar.pdf", b"%PDF")


def test_thumbnail_respects_exif_orientation_and_is_cached(project, session):
    put(project.fs_root, "Photos/01 January/portrait.jpg", photo_bytes(w=600, h=400, orientation=6))
    project.scan(session)
    a = project.load()[0].assets[0]
    assert (a.widthPx, a.heightPx) == (400, 600)                            # as displayed
    path = project.thumbnail(a, 200)
    with Image.open(path) as im:
        assert im.size[1] > im.size[0]
    mtime = os.path.getmtime(path)
    assert project.thumbnail(a, 200) == path and os.path.getmtime(path) == mtime


def test_month_names_match_folders():
    assert month_dir(2) == "Photos/03 March" and len(MONTHS) == 12


def test_summary_shows_home_as_tilde(project, monkeypatch, tmp_path):
    if project.storage.kind != "local":
        pytest.skip("local folders only")
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("USERPROFILE", str(tmp_path))                   # Windows
    s = project.summary()["storage"]
    assert s["location"] == project.storage.root and s["display"] == "~" + os.sep + "Calendar"
