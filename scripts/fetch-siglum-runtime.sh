#!/usr/bin/env bash
# Build a copy of the app that carries its own in-browser LaTeX engine, for hosts that block
# requests to other sites (a Claude artifact). Output: dist-artifact/ (~57 MB).
# Only the TeX Live bundles and packages this app's templates use are fetched.
set -euo pipefail
RELEASE=tl2026-0cc2592f50103429   # must match the installed @siglum/engine version
SRC=https://packages.siglum.org/releases/$RELEASE
FOLDER=siglum/releases/$RELEASE
OUT=dist-artifact

VITE_SIGLUM_LOCAL=$FOLDER npx vite build --outDir "$OUT" --emptyOutDir
mkdir -p "$OUT/$FOLDER"/{api/texlive,bundles,wasm}
cd "$OUT/$FOLDER"
files=(runtime.json xzwasm.js wasm/busytex.js wasm/busytex.wasm
  bundles/{bundles,file-manifest,file-to-package,package-deps}.json)
for b in core dvips extra-maps fmt-pdflatex fonts-cm fonts-lm-tfm fonts-lm-type1 fonts-misc graphics hyperref l3 tex-generic tex-latex-misc utils; do
  files+=("bundles/$b.data.gz")
done
for p in enumitem fontaxes microtype pdfcolmk xcharter xcolor xkeyval xstring; do files+=("api/texlive/$p"); done
for f in "${files[@]}"; do curl -sfL -o "$f" "$SRC/$f"; done
# The artifact host only serves common file types: data files get a .wasm suffix, which
# src/sandboxFetch.ts adds back to the engine's requests.
find . -type f ! -name '*.js' ! -name '*.json' ! -name '*.wasm' -exec mv {} {}.wasm \;
du -sh .
