"""Common interface of all storage locations.

Paths are always relative to the project folder and use ``/`` as separator. The lock and the manifest
need two atomic primitives that every adapter must provide reliably:

* ``create_exclusive`` – create the file only if it does not exist yet
* ``replace`` with ``if_match`` – replace the file only if its content (ETag) is unchanged

An adapter that cannot guarantee this must not pretend to offer a lock.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterator, Protocol


class StorageError(Exception):
    """Base class for storage errors."""


class NotFound(StorageError):
    pass


class AlreadyExists(StorageError):
    pass


class Conflict(StorageError):
    """The file was changed in the meantime (ETag does not match)."""


@dataclass(frozen=True)
class Entry:
    path: str          # relative to the project folder
    size: int
    mtime_ns: int
    is_dir: bool = False


class Storage(Protocol):
    kind: str

    def describe(self) -> str: ...
    def exists(self, path: str) -> bool: ...
    def stat(self, path: str) -> Entry: ...
    def age(self, path: str) -> float: ...  # seconds since the last write, measured with the storage's clock
    def version(self, path: str) -> str: ...  # changes on every write (ETag or similar), without reading the file
    def walk(self, prefix: str) -> Iterator[Entry]: ...
    def read(self, path: str) -> tuple[bytes, str]: ...
    def open_read(self, path: str): ...
    def local_path(self, path: str) -> str | None: ...
    def write(self, path: str, data: bytes) -> str: ...
    def create_exclusive(self, path: str, data: bytes) -> str: ...
    def replace(self, path: str, data: bytes, if_match: str | None) -> str: ...
    def delete(self, path: str, if_match: str | None = None) -> None: ...
    def move(self, src: str, dst: str) -> None: ...
    def copy(self, src: str, dst: str) -> None: ...
    def makedirs(self, path: str) -> None: ...
