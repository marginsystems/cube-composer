#!/usr/bin/env bash
# Builds the Open Web Arcade edition into dist/ (index.html at its root).
#
#   scripts/build-owa.sh
#
# Needs Node.js (for lessc). The PureScript bundle comes from prebuilt/main.js
# (see prebuilt/README.md), so no PureScript toolchain is needed.
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p dist/img dist/fonts

# Styles: same compiler major version as upstream's gulp-less, same output.
npx -y less@3.13.1 css/main.less dist/main.css

# Scripts: the upstream build of the game, plus the Open Web Arcade glue.
cp prebuilt/main.js dist/main.js
cp owa/owa.js dist/owa.js

# Page: the repository's index.html, with its dist/ paths made relative.
sed -e 's#href="dist/#href="#g' -e 's#src="dist/#src="#g' index.html > dist/index.html

cp img/cube-composer.svg img/favicon-32.png img/favicon-196.png dist/img/
cp fonts/roboto-condensed-latin-400-normal.woff2 fonts/roboto-condensed-latin-700-normal.woff2 dist/fonts/
cp fonts/OFL.txt dist/fonts/OFL.txt
cp LICENSE dist/LICENSE
cp THIRD-PARTY-NOTICES.md dist/THIRD-PARTY-NOTICES.md

echo "Built dist/:"
ls -R dist
