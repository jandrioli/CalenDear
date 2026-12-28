"""Command line: ``calendear serve`` starts the service, ``calendear init`` creates a project."""

from __future__ import annotations

import argparse
import ipaddress
import os
import secrets
import sys
from datetime import date
from urllib.parse import urlencode

from . import __version__
from .i18n import LANGS, _t, set_lang, system_lang


def _repo_static() -> str | None:
    here = os.path.dirname(os.path.abspath(__file__))
    for candidate in (os.path.join(here, "static"), os.path.join(here, "..", "..", "prototype", "dist")):
        if os.path.isfile(os.path.join(candidate, "index.html")):
            return os.path.abspath(candidate)
    return None


def _is_loopback(host: str) -> bool:
    if host in ("localhost", ""):
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def _lan_ip() -> str | None:
    """Address of this machine in the home network (for the link to the phone). Nothing is sent."""
    import socket
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("192.0.2.1", 9))                  # documentation address, only for route selection
            ip = s.getsockname()[0]
        return None if ip.startswith("127.") else ip
    except OSError:
        return None


def _url_host(host: str, for_browser: bool = False) -> str:
    """Host name for addresses: localhost for this machine, otherwise the bind address (IPv6 in brackets)."""
    if host in ("", "localhost", "127.0.0.1", "0.0.0.0", "::"):
        if host in ("0.0.0.0", "::") and not for_browser:
            return _lan_ip() or "localhost"
        return "localhost"
    return f"[{host}]" if ":" in host else host


def _probe(host: str, port: int) -> dict | None:
    """Response of /api/health if CalenDear is running there, otherwise None."""
    import json
    import urllib.request
    target = "127.0.0.1" if host in ("", "localhost", "0.0.0.0") else "::1" if host == "::" else host
    target = f"[{target}]" if ":" in target else target
    try:
        with urllib.request.urlopen(f"http://{target}:{port}/api/health", timeout=1.5) as r:
            data = json.loads(r.read().decode("utf-8"))
        return data if isinstance(data, dict) and data.get("ok") else None
    except Exception:                                 # nothing, or another program
        return None


def _bind(host: str, port: int):
    """Bind a socket to host:port and listen; None if the port is taken. The service takes over
    exactly this socket, so that nobody else can grab the port between checking and starting.
    Other errors (address does not exist on this machine, no IPv6) are passed on as OSError."""
    import errno
    import socket
    if not 0 < port < 65536:
        return None
    bind = "" if host == "0.0.0.0" else host
    family = socket.AF_INET6 if ":" in bind else socket.AF_INET
    sock = socket.socket(family, socket.SOCK_STREAM)
    try:
        if os.name == "nt":                           # don't share: no second program on the same port
            sock.setsockopt(socket.SOL_SOCKET, getattr(socket, "SO_EXCLUSIVEADDRUSE", socket.SO_REUSEADDR), 1)
        else:                                         # like uvicorn: restart possible right after stopping
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind((bind, port))
        sock.listen(128)
        sock.set_inheritable(True)
        return sock
    except OSError as e:
        sock.close()
        if e.errno in (errno.EADDRINUSE, errno.EACCES) or getattr(e, "winerror", None) in (10048, 10013):
            return None
        raise


class _Running:
    """The running instance in this data folder (running.json, readable only by the owner, contains the
    access key). That way a second start opens the same address instead of starting a second service."""

    def __init__(self, data_dir: str) -> None:
        self.path = os.path.join(data_dir, "running.json")

    def read(self) -> dict:
        import json
        try:
            with open(self.path, encoding="utf-8") as fh:
                data = json.load(fh)
            return data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            return {}

    def write(self, info: dict) -> None:
        import json
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = f"{self.path}.{os.getpid()}.tmp"
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(info, fh)
        os.replace(tmp, self.path)

    def clear(self, instance: str) -> None:
        if self.read().get("instance") == instance:
            try:
                os.remove(self.path)
            except OSError:
                pass

    def find(self) -> tuple[dict, dict] | None:
        """(running.json, health) of this data folder's instance, if it still answers – on whatever port
        it is running (it may have switched away from a taken port)."""
        info = self.read()
        port = info.get("port")
        if not isinstance(port, int):
            return None
        health = _probe(info.get("host", "127.0.0.1"), port)
        if health and health.get("instance") == info.get("instance"):
            return info, health
        return None


def _open_when_started(server, url: str) -> None:
    """Open the browser as soon as uvicorn is really listening (in the background)."""
    import threading
    import time
    import webbrowser

    def wait() -> None:
        for _ in range(300):
            if getattr(server, "started", False):
                webbrowser.open(url)
                return
            if getattr(server, "should_exit", False):
                return
            time.sleep(.1)
    threading.Thread(target=wait, daemon=True).start()


def _run_server(app, sock, browser_url: str | None) -> None:
    import uvicorn
    server = uvicorn.Server(uvicorn.Config(app, log_level="warning"))
    if browser_url:
        _open_when_started(server, browser_url)
    server.run(sockets=[sock])


def cmd_serve(args: argparse.Namespace) -> int:
    import webbrowser

    from .api import create_app
    from .config import Settings

    token = args.token
    settings = Settings.default(args.data_dir, args.cache_dir, token)
    running = _Running(settings.data_dir)
    query = {}
    if args.path:                                    # open the project right away: add it to the list
        from .config import Registry
        from .project import Project, ProjectError, separate_copy
        from .storage import LocalStorage
        try:
            p = Project.open(LocalStorage(args.path), "")
            separate_copy(p, Registry(settings).get(p.load()[0].id))
            s = p.summary()
        except ProjectError as e:
            print(_t("{path}: {error}  Create a new project with “calendear init {path}”.", path=args.path, error=e), file=sys.stderr)
            return 1
        Registry(settings).remember({"id": s["id"], "title": s["title"], "calendarYear": s["calendarYear"], "storage": s["storage"]})
        query["project"] = s["id"]
        print(_t("Project: {title} {year} ({location})", title=s["title"], year=s["calendarYear"], location=s["storage"]["location"]))

    # First look for our own instance (before binding: on macOS binding to 127.0.0.1 would also succeed
    # next to an instance that listens on all addresses)
    mine = running.find()
    if mine:                                         # already started (e.g. double-clicked twice): go there
        info, health = mine
        if health.get("version") != __version__:
            print(_t("CalenDear {version} is still running in another window. Please quit it there and start again.",
                     version=health.get("version", "?")), file=sys.stderr)
            return 1
        q = dict(query)
        if info.get("token"):
            q["token"] = info["token"]
        url = f"http://{_url_host(info.get('host', args.host), True)}:{info['port']}/"
        print(_t("CalenDear {version} is already running: {url}", version=__version__, url=url))
        if not args.no_browser:
            webbrowser.open(url + ("?" + urlencode(q) if q else ""))
        return 0
    try:
        port, sock = args.port, None
        for port in range(args.port, min(args.port + 20, 65536)):      # taken: try the next free ones
            sock = _bind(args.host, port)
            if sock:
                break
    except OSError as e:
        print(_t("The address {host} can't be used on this computer: {error}", host=args.host, error=e.strerror or e), file=sys.stderr)
        return 1
    if sock is None:
        print(_t("Port {port} is in use and no free port was found nearby. Choose another one with --port.", port=args.port), file=sys.stderr)
        return 1
    if port != args.port:
        print(_t("Port {old} is in use, CalenDear uses {new}.", old=args.port, new=port))

    if not _is_loopback(args.host) and not token:
        token = settings.token = secrets.token_urlsafe(16)
        print(_t("Note: the service is reachable on the network ({host}). Access only with the key.", host=args.host))
    if token:
        query["token"] = token
    app = create_app(settings, static_dir=args.static or _repo_static())
    suffix = "?" + urlencode(query) if query else ""
    shown = _url_host(args.host)
    print(_t("CalenDear {version} is running: {url}", version=__version__, url=f"http://{shown}:{port}/{suffix}"))
    if not _is_loopback(args.host):
        print(_t("Open this address (including the key) on your phone; it only works on your home network."))
    print(_t("API documentation: {url}", url=f"http://{shown}:{port}/api/docs"))
    print(_t("Keep this window open while you work on the calendar. To quit, press Ctrl+C or close the window."))
    running.write({"instance": settings.instance, "pid": os.getpid(), "host": args.host, "port": port,
                   "token": token, "version": __version__})
    try:
        _run_server(app, sock, None if args.no_browser else f"http://{_url_host(args.host, True)}:{port}/{suffix}")
    except KeyboardInterrupt:
        pass
    finally:
        running.clear(settings.instance)
        sock.close()
    return 0


def cmd_init(args: argparse.Namespace) -> int:
    from .config import Registry, Settings
    from .project import Project
    from .storage import LocalStorage

    storage = LocalStorage(args.path)
    os.makedirs(storage.root, exist_ok=True)
    settings = Settings.default(args.data_dir, args.cache_dir)
    lang = args.language or system_lang()
    title = args.title or _t("Family Calendar")
    p = Project.create(storage, "", title=title, calendar_year=args.year, source_year=args.source_year or args.year - 1, language=lang)
    s = p.summary()
    Registry(settings).remember({"id": s["id"], "title": s["title"], "calendarYear": s["calendarYear"], "storage": s["storage"]})
    print(_t("Project “{title}” for {year} created in {root}", title=title, year=args.year, root=storage.root))
    print(_t("Put photos into the month folders under {photos}/ or add them later in the app.", photos=s["storage"]["folders"]["photos"]))
    return 0


def with_default_command(argv: list[str]) -> list[str]:
    """Without a command "serve" applies, also with options before or after it (``calendear --data-dir X --no-browser``)."""
    i = 0
    while i < len(argv) and argv[i] in ("--data-dir", "--cache-dir") or i < len(argv) and argv[i].startswith(("--data-dir=", "--cache-dir=")):
        i += 1 if "=" in argv[i] else 2
    if i < len(argv) and argv[i] in ("serve", "init", "-h", "--help", "--version"):
        return argv
    return [*argv[:i], "serve", *argv[i:]]


def main(argv: list[str] | None = None) -> None:
    for stream in (sys.stdout, sys.stderr):           # accented letters and arrows also in old Windows consoles
        try:
            stream.reconfigure(errors="replace")
        except (AttributeError, ValueError):
            pass
    set_lang(system_lang())                            # before the parser, so that the help is translated too
    parser = argparse.ArgumentParser(prog="calendear", description=_t("Local service for the family photo calendar."))
    parser.add_argument("--version", action="version", version=f"calendear {__version__}")
    parser.add_argument("--data-dir", help=_t("Where the project list and drafts are kept (default depends on the operating system, see README)"))
    parser.add_argument("--cache-dir", help=_t("Where thumbnails are kept (default depends on the operating system)"))
    sub = parser.add_subparsers(dest="cmd")

    s = sub.add_parser("serve", help=_t("Start the service (default: reachable from this computer only)"))
    s.add_argument("path", nargs="?", help=_t("Project folder to open right away"))
    s.add_argument("--host", default="127.0.0.1", help=_t("Bind address; 0.0.0.0 for access from your home network"))
    s.add_argument("--port", type=int, default=8470)
    s.add_argument("--token", help=_t("Access key; generated automatically for network access"))
    s.add_argument("--static", help=_t("Folder with the app (default: inside the package or prototype/dist)"))
    s.add_argument("--no-browser", action="store_true", help=_t("Don’t open the browser automatically"))
    s.set_defaults(func=cmd_serve)

    i = sub.add_parser("init", help=_t("Create a new project in a folder"))
    i.add_argument("path")
    i.add_argument("--year", type=int, default=date.today().year + 1, help=_t("Calendar year (default: next year)"))
    i.add_argument("--source-year", type=int, help=_t("Year the photos are from (default: calendar year − 1)"))
    i.add_argument("--title", help=_t("Title (default: “Family Calendar”)"))
    i.add_argument("--language", choices=LANGS, help=_t("Calendar language (default: system language)"))
    i.set_defaults(func=cmd_init)

    args = parser.parse_args(with_default_command(list(sys.argv[1:] if argv is None else argv)))
    sys.exit(args.func(args))
