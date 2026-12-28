#!/bin/sh
set -eu
cd "$(dirname "$0")"

# The app script, shared by both builds. $1 is the value of I18N_CATALOG_DIR:
#   null     → all catalogs are inline (single-file build, dist/calendear.html)
#   'locales/' → catalogs are loaded on demand from that folder (dist/index.html)
app_script() {
  echo '<script>'
  cat fonts/fonts.js src/schoolholidays.js
  echo "const I18N_CATALOG_DIR = $1;"
  node ../tools/i18n.cjs langs
  if [ "$1" = "null" ]; then
    all=$(node ../tools/i18n.cjs js)                   # separate step: a pipe would hide a failure
    printf '%s\n' "$all" | tail -n +2
  else
    echo 'const I18N_DATA = {};'
  fi
  cat src/i18n.js src/jpeg.js src/pdf.js src/a1_core.js src/a2_photos.js src/a3_render.js src/a4_ui.js src/a5_actions.js src/a6_editor.js src/a7_export.js src/a9_place.js src/b1_service.js src/b2_print.js src/b3_faces.js src/b4_adjust.js src/b5_series.js src/b6_people.js src/b7_loupe.js src/b8_fonts.js src/b9_lightbox.js src/a8_wall.js
  echo '</script>'
}

# Complete HTML page; $1 as for app_script
page() {
  printf '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
  printf '<link rel="icon" href="data:image/svg+xml,%%3Csvg xmlns=%%27http://www.w3.org/2000/svg%%27 viewBox=%%270 0 20 20%%27%%3E%%3Ccircle cx=%%275%%27 cy=%%275%%27 r=%%274%%27 fill=%%27%%2300a0e3%%27/%%3E%%3Ccircle cx=%%2715%%27 cy=%%275%%27 r=%%274%%27 fill=%%27%%23e5007e%%27/%%3E%%3Ccircle cx=%%275%%27 cy=%%2715%%27 r=%%274%%27 fill=%%27%%23ffd500%%27/%%3E%%3Ccircle cx=%%2715%%27 cy=%%2715%%27 r=%%274%%27 fill=%%27%%231a2028%%27/%%3E%%3C/svg%%3E">\n'
  printf '<title>CalenDear</title>\n'
  printf '<style>:root{color-scheme:light;padding:env(safe-area-inset-top,0) 0 env(safe-area-inset-bottom,0)}body{margin:0;font:14px system-ui}img{max-width:100%%}[hidden]{display:none!important}</style>\n'
  # App font (IBM Plex, OFL) embedded: the app loads nothing from third-party servers
  printf '<style>'
  printf '@font-face{font-family:"IBM Plex Sans";font-weight:400 600;font-display:swap;src:url(data:font/woff2;base64,%s) format("woff2")}' "$(base64 < fonts/plex/IBMPlexSans-Var.woff2 | tr -d '\n')"
  for w in 400 500; do
    printf '@font-face{font-family:"IBM Plex Mono";font-weight:%s;font-display:swap;src:url(data:font/woff2;base64,%s) format("woff2")}' "$w" "$(base64 < fonts/plex/IBMPlexMono-$w.woff2 | tr -d '\n')"
  done
  printf '</style>\n'
  printf '<style>'; cat src/style.css; printf '</style>\n'
  printf '</head>\n<body>\n'
  cat src/body.html
  app_script "$1"
  printf '\n</body>\n</html>\n'
}

mkdir -p dist
# One catalog file per language, for the split build (dist/index.html)
rm -rf dist/locales
mkdir -p dist/locales
for po in locales/*.po; do
  l=$(basename "$po" .po)
  node ../tools/i18n.cjs js "$l" > "dist/locales/$(printf '%s' "$l" | tr '_' '-').js"
done
# Single file with everything inline, also offline without the locales folder
page null > dist/calendear.html
# App page that loads its language files from dist/locales/ on demand
page "'locales/'" > dist/index.html
