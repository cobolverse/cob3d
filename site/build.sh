#!/bin/sh
# Lay the site out in $1: the pages, and everything they import, as they are in the repo.
set -eu
out=${1:-_site}
rm -rf "$out"; mkdir -p "$out"
cp index.html three.html compare.html "$out"/
cp -r demo src cobol models "$out"/
mkdir -p "$out/test"; cp test/reference.mjs "$out/test/"
mkdir -p "$out/vendor"; cp -r vendor/cobgl vendor/three "$out/vendor/"
touch "$out/.nojekyll"
echo "built $out"
