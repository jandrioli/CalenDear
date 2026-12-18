import pytest

from calendear.storage import AlreadyExists, Conflict, LocalStorage, StorageError


def test_create_exclusive_and_replace(tmp_path):
    s = LocalStorage(str(tmp_path))
    etag = s.create_exclusive("a/b.json", b"1")
    with pytest.raises(AlreadyExists):
        s.create_exclusive("a/b.json", b"2")
    etag2 = s.replace("a/b.json", b"2", if_match=etag)
    with pytest.raises(Conflict):
        s.replace("a/b.json", b"3", if_match=etag)        # stale version
    assert s.read("a/b.json") == (b"2", etag2)


def test_move_never_overwrites_and_keeps_bytes(tmp_path):
    s = LocalStorage(str(tmp_path))
    s.write("x/one.jpg", b"ONE")
    s.write("y/one.jpg", b"OTHER")
    with pytest.raises(AlreadyExists):
        s.move("x/one.jpg", "y/one.jpg")
    assert s.read("y/one.jpg")[0] == b"OTHER"
    s.move("x/one.jpg", "z/one.jpg")
    assert s.read("z/one.jpg")[0] == b"ONE" and not s.exists("x/one.jpg")


def test_paths_stay_inside_project(tmp_path):
    s = LocalStorage(str(tmp_path / "p"))
    with pytest.raises(StorageError):
        s.read("../secret.txt")
