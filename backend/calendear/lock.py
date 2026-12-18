"""Project-wide editing lock with limited lifetime (lease).

The lock file ``.calendear/lock.json`` contains a random session ID, editor, device,
creation time, last heartbeat and expiry time. Acquiring, renewing and releasing work exclusively
through the storage's atomic primitives (exclusive creation, replacing with ETag check):

* If the file is free, exactly one client wins the exclusive creation.
* If a lock has expired, it is taken over by conditional replacing; of two simultaneous
  takeovers exactly one wins.
* Renewing and releasing only succeed with the matching session and an unchanged state.
"""

from __future__ import annotations

import json
import secrets
import socket
import time
from dataclasses import asdict, dataclass

from .i18n import _t
from .schema import META_DIR
from .storage import AlreadyExists, Conflict, NotFound, Storage

LOCK_PATH = f"{META_DIR}/lock.json"
HANDOVER_PATH = f"{META_DIR}/handover.json"   # request to take over editing, and the answer to it
DEFAULT_LEASE = 120.0
FORCE_AFTER = 45.0                            # how long without an answer before one may take over (after a warning)


class LockError(Exception):
    pass


class Locked(LockError):
    def __init__(self, info: "LockInfo", age: float | None = None) -> None:
        super().__init__(_t("Locked by {holder} on {device}", holder=info.holder, device=info.device))
        self.info = info
        self.age = age


class LockLost(LockError):
    """Our own lock no longer belongs to this session (expired and taken over, or removed)."""


@dataclass
class LockInfo:
    session: str
    holder: str
    device: str
    created: float
    heartbeat: float
    expires: float

    @property
    def expired(self) -> bool:
        return time.time() > self.expires

    def public(self, age: float | None = None) -> dict:
        d = asdict(self)
        d.pop("session")
        d["expired"] = self.expired
        if age is not None:                    # seconds since the last sign of life, with the storage's clock
            d["age"] = round(age, 1)
        return d


def new_session() -> str:
    return secrets.token_urlsafe(18)


class ProjectLock:
    def __init__(self, storage: Storage, lease: float = DEFAULT_LEASE) -> None:
        self.storage = storage
        self.lease = lease

    def age(self) -> float | None:
        """Seconds since the lock file was last written, with the storage's clock; None if unknown."""
        try:
            return self.storage.age(LOCK_PATH)
        except Exception:                      # e.g. a server without Last-Modified: then the timestamps count
            return None

    def stale(self, info: LockInfo, age: float | None) -> bool:
        """Is someone else's lock orphaned? Decided with the storage's clock (since when has nobody written
        signs of life) against the lifetime the owner entered (expiry minus last sign of life, both from
        the owner's clock, hence reliable as a duration) – not with the expiry time by someone else's clock: if
        a machine's clock runs a few minutes fast, it would otherwise keep taking over other people's locks."""
        if age is None:
            return info.expired
        lease = info.expires - info.heartbeat
        return age > (lease if 0 < lease < 86400 else self.lease)

    def read(self) -> tuple[LockInfo | None, str | None]:
        try:
            data, etag = self.storage.read(LOCK_PATH)
        except NotFound:
            return None, None
        try:
            return LockInfo(**json.loads(data)), etag
        except (ValueError, TypeError):
            # an unreadable lock file counts as expired so that it can be taken over in a controlled way
            return LockInfo("", "?", "?", 0, 0, 0), etag

    def _payload(self, session: str, holder: str, created: float | None = None) -> bytes:
        now = time.time()
        info = LockInfo(session, holder, socket.gethostname(), created or now, now, now + self.lease)
        return json.dumps(asdict(info), indent=2).encode()

    def acquire(self, session: str, holder: str) -> LockInfo:
        try:
            self.storage.create_exclusive(LOCK_PATH, self._payload(session, holder))
            return self.read()[0]  # type: ignore[return-value]
        except AlreadyExists:
            pass
        info, etag = self.read()
        if info is None:                       # released in the meantime: try again
            return self.acquire(session, holder)
        if info.session == session:
            return self.heartbeat(session)
        age = self.age()
        if not self.stale(info, age):
            raise Locked(info, age)
        try:                                   # take over an expired lock in a controlled way
            self.storage.replace(LOCK_PATH, self._payload(session, holder), if_match=etag)
        except Conflict:
            current, _ = self.read()
            raise Locked(current or info, self.age())
        return self.read()[0]  # type: ignore[return-value]

    def heartbeat(self, session: str, holder: str | None = None) -> LockInfo:
        info, etag = self.read()
        if info is None or info.session != session:
            raise LockLost(_t("The lock no longer belongs to this session."))
        try:
            self.storage.replace(LOCK_PATH, self._payload(session, holder or info.holder, info.created), if_match=etag)
        except Conflict as e:
            # Someone wrote the file at the same time. If it was the same session (two signs of life at once,
            # e.g. when a tab becomes visible again), the lock is fresh and still ours – nothing lost.
            current, _ = self.read()
            if current is not None and current.session == session and not current.expired:
                return current
            raise LockLost(_t("The lock was changed in the meantime.")) from e
        return self.read()[0]  # type: ignore[return-value]

    def release(self, session: str) -> None:
        info, etag = self.read()
        if info is None or info.session != session:
            return
        try:
            self.storage.delete(LOCK_PATH, if_match=etag)
        except (Conflict, NotFound):
            pass

    def check(self, session: str | None) -> LockInfo:
        """For write access: the lock must belong to this session and be valid."""
        info, _ = self.read()
        if not session or info is None or info.session != session:
            raise LockLost(_t("Acquire the editing lock before making changes."))
        if info.expired:
            # Expired, but nobody took over (sleep mode, frozen tab): renew instead of losing it
            return self.heartbeat(session)
        return info


# -- Handover ------------------------------------------------------------------------------------
# Whoever can only view sends a request; whoever is editing hands over, asks for a few minutes or declines. If a
# request stays unanswered (nobody at the other machine, window asleep), the requester may take over after a while
# and a warning. The request lies next to the lock in the project so that it works across two machines;
# waiting times are measured by the storage's clock.
class Handover:
    def __init__(self, lock: ProjectLock) -> None:
        self.lock = lock
        self.storage = lock.storage

    def read(self) -> tuple[dict | None, float | None]:
        try:
            data, _ = self.storage.read(HANDOVER_PATH)
            req = json.loads(data)
        except (NotFound, ValueError):
            return None, None
        try:
            age = self.storage.age(HANDOVER_PATH)
        except Exception:
            age = None
        return (req if isinstance(req, dict) and req.get("session") else None), age

    def public(self, session: str | None) -> dict | None:
        req, age = self.read()
        if not req:
            return None
        out = {"name": req.get("name", ""), "status": req.get("status", "open"), "minutes": req.get("minutes"),
               "mine": bool(session) and req["session"] == session, "age": None if age is None else round(age, 1)}
        out["forceIn"] = None if age is None else max(0.0, round(self._wait(req) - age, 1))
        return out

    @staticmethod
    def _wait(req: dict) -> float:
        """Seconds without an answer after which a takeover is allowed; with "soon" the requested time is added."""
        if req.get("status") == "later":
            return float(req.get("minutes") or 5) * 60 + FORCE_AFTER
        return FORCE_AFTER

    def _write(self, req: dict) -> None:
        self.storage.write(HANDOVER_PATH, json.dumps(req, indent=2).encode())

    def clear(self, session: str | None = None) -> None:
        req, _ = self.read()
        if req and (session is None or req.get("session") == session):
            try:
                self.storage.delete(HANDOVER_PATH)
            except (NotFound, Conflict):
                pass

    def ask(self, session: str, name: str) -> None:
        self._write({"id": new_session(), "session": session, "name": name[:80], "status": "open", "asked": time.time()})

    def answer(self, holder_session: str, status: str, minutes: int | None = None) -> None:
        info, _ = self.lock.read()
        if not holder_session or info is None or info.session != holder_session:
            raise LockLost(_t("The lock no longer belongs to this session."))
        req, _ = self.read()
        if not req:
            return
        req.update(status=status, minutes=minutes if status == "later" else None)
        self._write(req)

    def give(self, holder_session: str) -> LockInfo:
        """Hand editing over to the requester: the lock belongs to her session immediately."""
        info, etag = self.lock.read()
        if not holder_session or info is None or info.session != holder_session:
            raise LockLost(_t("The lock no longer belongs to this session."))
        req, _ = self.read()
        if not req:
            raise LockError(_t("There is no request."))
        try:
            self.storage.replace(LOCK_PATH, self.lock._payload(req["session"], req.get("name") or "?"), if_match=etag)
        except Conflict as e:
            raise LockLost(_t("The lock was changed in the meantime.")) from e
        req.update(status="granted")
        self._write(req)
        return self.lock.read()[0]  # type: ignore[return-value]

    def force(self, session: str, name: str) -> LockInfo:
        """Take over without consent – only after our own request has stayed unanswered long enough."""
        req, age = self.read()
        if not req or req.get("session") != session or req.get("status") not in ("open", "later"):
            raise LockError(_t("Request editing first."))
        if age is None:                         # storage without modification time: then use our own clock
            age = time.time() - float(req.get("asked") or time.time())
        if age < self._wait(req):
            raise LockError(_t("Please wait a little longer for an answer."))
        info, etag = self.lock.read()
        payload = self.lock._payload(session, name or req.get("name") or "?")
        try:
            if info is None:
                self.storage.create_exclusive(LOCK_PATH, payload)
            else:
                self.storage.replace(LOCK_PATH, payload, if_match=etag)
        except (Conflict, AlreadyExists) as e:
            raise LockError(_t("The lock was changed in the meantime.")) from e
        req.update(status="forced")
        self._write(req)
        return self.lock.read()[0]  # type: ignore[return-value]
