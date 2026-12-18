#!/bin/sh
# Starts CalenDear (macOS and Linux). In the release folder this script sits next to the package calendear-*.whl;
# in the repository it takes the service from backend/ and the app from prototype/dist.
# Only uv (https://docs.astral.sh/uv/) is needed: it sets up Python and all packages in the user folder.
# Further arguments are passed on to "calendear serve", e.g. --host 0.0.0.0 for the phone.
HERE=$(cd "$(dirname "$0")" && pwd)
# Started without a terminal (double-click in the file manager): restart in a terminal window, so the question is
# visible and closing the window stops CalenDear. Only with a graphical session: without a screen (e.g. over SSH or
# as a service) the window could not open, so CalenDear keeps running here.
if [ ! -t 0 ] && [ -z "${CALENDEAR_IN_TERMINAL:-}" ] && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
  export CALENDEAR_IN_TERMINAL=1
  for t in x-terminal-emulator gnome-terminal konsole xfce4-terminal xterm; do
    command -v "$t" >/dev/null 2>&1 || continue
    case "$t" in
      gnome-terminal) exec "$t" -- "$HERE/$(basename "$0")" "$@" ;;
      xfce4-terminal) exec "$t" -x "$HERE/$(basename "$0")" "$@" ;;
      *) exec "$t" -e "$HERE/$(basename "$0")" "$@" ;;
    esac
  done
fi
PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
export PATH

if ! command -v uv >/dev/null 2>&1; then
  echo "CalenDear needs the helper program uv (by Astral) once. It sets up Python and everything else"
  echo "for CalenDear in your user folder; nothing is installed system-wide."
  if [ ! -t 0 ]; then                                # nobody can answer: install nothing without consent
    echo "Please start this script in a terminal."
    exit 1
  fi
  printf 'Install uv now? [Y/n] '
  read -r answer || answer=n
  case "$answer" in
    [nN]*) echo "Cancelled. To install uv yourself: https://docs.astral.sh/uv/"; exit 1 ;;
  esac
  if command -v curl >/dev/null 2>&1; then curl -LsSf https://astral.sh/uv/install.sh | sh
  else wget -qO- https://astral.sh/uv/install.sh | sh; fi
  if ! command -v uv >/dev/null 2>&1; then
    echo "uv could not be installed. Please install it yourself: https://docs.astral.sh/uv/"
    exit 1
  fi
fi

REFRESH=
WHEEL=$(ls "$HERE"/calendear-*.whl 2>/dev/null | tail -n 1)
if [ -n "$WHEEL" ]; then
  FROM=$WHEEL
elif [ -f "$HERE/../backend/pyproject.toml" ]; then
  FROM="$HERE/../backend"
  REFRESH="--reinstall-package calendear"            # in the repository: rebuild changed code every time
  set -- --static "$HERE/../prototype/dist" "$@"
else
  echo "The CalenDear package (calendear-*.whl) is missing next to this script."
  exit 1
fi

echo "Starting CalenDear. The first start downloads about 150 MB and takes a few minutes."
# shellcheck disable=SC2086
exec uvx --python 3.12 $REFRESH --from "$FROM" --with pillow-heif calendear serve "$@"
