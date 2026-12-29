#!/bin/sh
# Lay the site out in $1: the pages, and everything they import, as they are in the repo.
set -eu
out=${1:-_site}
rm -rf "$out"; mkdir -p "$out"
cp index.html three.html compare.html effects.html system.html stockroom.html "$out"/
cp -r demo src cobol models bench "$out"/
rm -f "$out/bench/ci.mjs"
mkdir -p "$out/test"; cp test/reference.mjs "$out/test/"
mkdir -p "$out/vendor"; cp -r vendor/cobgl vendor/three "$out/vendor/"
commit=$(git rev-parse HEAD 2>/dev/null || echo "")
printf '{ "commit": "%s", "built": "%s" }\n' "$commit" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$out/bench/version.json"
touch "$out/.nojekyll"
echo "built $out"
