# Prebuilt `main.js`

`main.js` in this folder is the compiled game exactly as the upstream author
serves it, downloaded on 2026-12-08 from
<https://david-peter.de/cube-composer/dist/main.js>.

- sha256: `1d0fba559f402f1d72622435f260a9de43a2f4f5b62158b89fa3a087f42086e2`
- It is the output of upstream's `gulp` build (`concat` task): Sortable 1.14.0
  (MIT) followed by the PureScript bundle of `src/` and its bower
  dependencies, not minified.
- It matches upstream commit `83e5b66`: every level id (0.1 to 5.4) and every
  level and function name in `src/Levels/*.purs` appears in it.

Why it is checked in: the source build needs `purescript@0.11.6`, which only
ships an x86_64 macOS binary. It cannot run on Apple Silicon without Rosetta,
so the Open Web Arcade edition reuses the author's own build of the same MIT
code instead of a fresh compile. None of the `.purs` sources were changed;
every Open Web Arcade change lives outside this file (`owa/owa.js`,
`css/main.less`, `index.html`).

With a working PureScript toolchain, upstream's `gulp` rebuilds this file
from source as `dist/main.js`; copy that over `prebuilt/main.js` to ship a
fresh compile.
