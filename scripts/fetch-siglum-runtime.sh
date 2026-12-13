#!/usr/bin/env bash
# Build a copy of the app that carries its own LaTeX engine (TeX Live in WebAssembly), so it
# compiles with no outside requests. Two targets:
#   artifact (default)  dist-artifact/ for hosts that block other sites (a Claude artifact)
#   mobile              dist-mobile/, the web content of the iOS and Android apps (Capacitor)
# Only the TeX Live bundles and packages this app's templates use are fetched (~57 MB).
set -euo pipefail
TARGET=${1:-artifact}
RELEASE=tl2026-0cc2592f50103429   # must match the installed @siglum/engine version
SRC=https://packages.siglum.org/releases/$RELEASE
FOLDER=siglum/releases/$RELEASE
case "$TARGET" in
  artifact) OUT=dist-artifact; RENAME=1 ;;
  mobile)   OUT=dist-mobile;   RENAME=0 ;;
  *) echo "usage: $0 [artifact|mobile]" >&2; exit 2 ;;
esac

VITE_SIGLUM_LOCAL=$FOLDER VITE_SIGLUM_SHIM=$RENAME VITE_MOBILE=$([ "$TARGET" = mobile ] && echo 1 || echo 0) \
  npx vite build --outDir "$OUT" --emptyOutDir
mkdir -p "$OUT/$FOLDER"/{api/texlive,bundles,wasm}
# Downloads are cached between builds in .siglum-cache/ (the files never change for a release).
CACHE=$PWD/.siglum-cache/$RELEASE
mkdir -p "$CACHE"/{api/texlive,bundles,wasm}
cd "$OUT/$FOLDER"
files=(runtime.json xzwasm.js wasm/busytex.js wasm/busytex.wasm
  bundles/{bundles,file-manifest,file-to-package,package-deps}.json)
for b in core dvips extra-maps fmt-pdflatex fonts-cm fonts-lm-tfm fonts-lm-type1 fonts-misc graphics hyperref l3 tex-generic tex-latex-misc utils; do
  files+=("bundles/$b.data.gz")
done
for p in enumitem fontaxes lato microtype mweights pdfcolmk tex-gyre xcharter xcolor xkeyval xstring; do files+=("api/texlive/$p"); done
for f in "${files[@]}"; do
  [ -s "$CACHE/$f" ] || curl -sfL --retry 3 -o "$CACHE/$f" "$SRC/$f"
  cp "$CACHE/$f" "$f"
done
if [ "$RENAME" = 1 ]; then
  # The artifact host only serves common file types: data files get a .wasm suffix, which
  # src/sandboxFetch.ts adds back to the engine's requests.
  find . -type f ! -name '*.js' ! -name '*.json' ! -name '*.wasm' -exec mv {} {}.wasm \;
fi
du -sh .
