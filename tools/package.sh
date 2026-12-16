#!/bin/sh
# Release bauen: Paket (Wheel) mit eingebauter Oberfläche und ein ZIP zum Herunterladen mit Startskripten.
# Aufruf:  tools/package.sh            → release/calendear-<version>-py3-none-any.whl, release/CalenDear-<version>.zip
#          tools/package.sh --check    → zusätzlich: Paket in frischer Umgebung installieren, Dienst starten, prüfen
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"
VERSION=$(sed -n 's/^__version__ = "\(.*\)"/\1/p' backend/calendear/__init__.py)
OUT="$ROOT/release"
rm -rf "$OUT" backend/build backend/calendear/static
mkdir -p "$OUT" backend/calendear/static

prototyp/build.sh
cp prototyp/dist/index.html backend/calendear/static/index.html
# Die Kopie nur fürs Paket; danach wieder weg, sonst verdeckt sie in einer Entwicklungs-Installation prototyp/dist
cleanup() { rm -rf "$ROOT/backend/calendear/static" "$ROOT/backend/build"; }
trap cleanup EXIT
trap 'cleanup; exit 130' INT TERM                       # dash führt den EXIT-Trap bei Strg+C nicht aus
(cd backend && python3 -m pip wheel . --no-deps -q -w "$OUT")
WHEEL="$OUT/calendear-$VERSION-py3-none-any.whl"
[ -f "$WHEEL" ] || { echo "Paket fehlt: $WHEEL" >&2; exit 1; }
python3 - "$WHEEL" <<'PY'
import sys, zipfile
names = zipfile.ZipFile(sys.argv[1]).namelist()
for need in ("calendear/static/index.html", "calendear/models/face_detection_yunet_2023mar.onnx", "calendear/icc/README.md", "calendear/locales/de.po"):
    assert need in names, f"{need} fehlt im Paket"
PY

DIR="$OUT/CalenDear-$VERSION"
mkdir -p "$DIR"
cp "$WHEEL" "$DIR/"
cp start/calendear.sh "$DIR/CalenDear.command"          # macOS: Doppelklick öffnet das Terminal
cp start/calendear.sh "$DIR/calendear.sh"                # Linux
python3 -c "import sys; d=open(sys.argv[1],'rb').read().replace(b'\r\n',b'\n'); open(sys.argv[2],'wb').write(d.replace(b'\n',b'\r\n'))" \
  start/CalenDear.bat "$DIR/CalenDear.bat"               # Windows; cmd braucht CRLF, sonst springt goto daneben
cp start/README.txt LICENSE "$DIR/"
chmod +x "$DIR/CalenDear.command" "$DIR/calendear.sh"
(cd "$OUT" && rm -f "CalenDear-$VERSION.zip" && python3 - "CalenDear-$VERSION" <<'PY'
import os, sys, zipfile
base = sys.argv[1]
with zipfile.ZipFile(base + ".zip", "w", zipfile.ZIP_DEFLATED) as z:
    for name in sorted(os.listdir(base)):
        path = os.path.join(base, name)
        info = zipfile.ZipInfo.from_file(path, arcname=f"{base}/{name}")
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = (0o100755 if os.access(path, os.X_OK) else 0o100644) << 16   # Ausführbar bleibt ausführbar
        with open(path, "rb") as fh:
            z.writestr(info, fh.read())
PY
)
rm -rf "$DIR"
echo "CalenDear $VERSION:"; ls -l "$OUT"

[ "${1:-}" = "--check" ] || exit 0
# Probelauf wie bei einem Nutzer: frische Umgebung, nur das Paket, Dienst starten, Oberfläche und API abfragen
TMP=$(mktemp -d)
python3 -m venv "$TMP/venv"
"$TMP/venv/bin/pip" install -q "$WHEEL"
PORT=8599
"$TMP/venv/bin/calendear" --data-dir "$TMP/data" --cache-dir "$TMP/cache" serve --no-browser --port $PORT > "$TMP/log" 2>&1 &
PID=$!
ok=
for _ in $(seq 1 50); do
  if python3 -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:$PORT/api/health').status==200 else 1)" 2>/dev/null; then ok=1; break; fi
  sleep 0.3
done
python3 - "$PORT" "$VERSION" <<'PY' || ok=
import json, sys, urllib.request
port, version = sys.argv[1], sys.argv[2]
health = json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health"))
assert health["version"] == version, health
page = urllib.request.urlopen(f"http://127.0.0.1:{port}/").read().decode("utf-8")
assert "<title>CalenDear</title>" in page and "serviceScan" in page, "Oberfläche fehlt"
print("Probelauf: Dienst", health["version"], "liefert die Oberfläche aus.")
PY
kill $PID 2>/dev/null || true
cat "$TMP/log"
rm -rf "$TMP"
[ -n "$ok" ] || { echo "Probelauf fehlgeschlagen" >&2; exit 1; }
