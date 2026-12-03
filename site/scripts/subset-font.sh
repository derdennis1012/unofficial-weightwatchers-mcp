#!/usr/bin/env bash
# Rebuilds public/fonts/mona-sans.woff2: Mona Sans (latin, variable) cut down to the glyphs and the axis
# ranges the site uses (wght 400-600, wdth 100-112). About half the size of the full file.
# Needs uv (fonttools runs through uvx). Run after changing the font-weight/font-stretch range in styles.css.
set -euo pipefail
cd "$(dirname "$0")/.."
SRC=node_modules/@fontsource-variable/mona-sans/files/mona-sans-latin-wdth-normal.woff2
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
uvx --from 'fonttools[woff]' pyftsubset "$SRC" \
  --unicodes='U+0020-007E,U+00A0-00FF,U+2013,U+2014,U+2018,U+2019,U+201C,U+201D,U+2022,U+2026,U+2190-2193,U+2212,U+2715' \
  --layout-features='kern,liga,calt,tnum,case' --flavor=woff2 --output-file="$TMP/sub.woff2"
uvx --from 'fonttools[woff]' fonttools varLib.instancer "$TMP/sub.woff2" wght=400:600 wdth=100:112 -o public/fonts/mona-sans.woff2
ls -l public/fonts/mona-sans.woff2
