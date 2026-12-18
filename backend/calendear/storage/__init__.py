"""Storage adapters: local folder and WebDAV with the same interface."""

from .base import Entry, Storage, StorageError, NotFound, AlreadyExists, Conflict
from .local import LocalStorage

__all__ = ["Entry", "Storage", "StorageError", "NotFound", "AlreadyExists", "Conflict", "LocalStorage"]
