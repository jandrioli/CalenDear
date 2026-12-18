#!/bin/sh
# Set the version number everywhere: package, download links and sample output in the READMEs and on the website.
# Usage: tools/version.sh 1.4.0   (then rename the [Unreleased] section in the CHANGELOG)
set -e
new="$1"
case "$new" in [0-9]*.[0-9]*.[0-9]*) ;; *) echo "Usage: tools/version.sh X.Y.Z" >&2; exit 1 ;; esac
cd "$(dirname "$0")/.."
old=$(sed -n 's/^__version__ = "\(.*\)"/\1/p' backend/calendear/__init__.py)
[ "$old" = "$new" ] && { echo "Already $new"; exit 0; }
oldmm=${old%.*}; newmm=${new%.*}
files="backend/calendear/__init__.py README.md backend/README.md site/index.html"
for f in $files; do
  # full number everywhere; on the website also the short form, as in "Version 1.3" or "in 1.3"
  sed -i.bak -e "s/$(echo "$old" | sed 's/\./\\./g')/$new/g" "$f"
  case "$f" in site/*) sed -i.bak -e "s/\([ >]\)$(echo "$oldmm" | sed 's/\./\\./g')\([<\" ]\)/\1$newmm\2/g" "$f" ;; esac
  rm -f "$f.bak"
done
echo "Version $old → $new. Now in CHANGELOG.md: ## [Unreleased] → ## [$new] – $(date +%Y-%m-%d)"
grep -rnF "$old" $files || true
