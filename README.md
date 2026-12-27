![cube composer](https://raw.githubusercontent.com/sharkdp/cube-composer/master/img/cube-composer.png)

A puzzle game inspired by functional programming,
written in [PureScript](https://github.com/purescript/purescript).

[**Play it online!**](https://david-peter.de/cube-composer)

## Open Web Arcade edition

This fork (branch `openwebarcade`) prepares cube composer to be self-hosted on
[Open Web Arcade](https://openwebarcade.com) as a Restored Arcade Fork.
Restored on 2026-12-08 by Marat Arguinbaev ([marginsystems](https://github.com/marginsystems)).
The game, its levels and all credit belong to David Peter; it stays under the
MIT License (see [`LICENSE`](LICENSE)).

What changed:

- **No external requests.** Roboto Condensed is self-hosted from
  [`fonts/`](fonts/) (SIL OFL 1.1, see [`fonts/OFL.txt`](fonts/OFL.txt))
  instead of Google Fonts. The Google Analytics snippet and the GitHub stars
  iframe are gone, and `ga()` is stubbed so level changes keep working.
- **Full-viewport studio stage & centered rendering.** A 960px widescreen
  drafting-studio layout scales smoothly to fit any window or iframe with
  fixed-height function panels so the scale never jumps between levels.
  `owa/owa.js` records the isometric pipeline and goal passes as vector
  polygons to center and auto-fit both the pipeline steps and the target cube
  regardless of step count, and upgrades the Goal Pattern preview to an
  interactive 3D turntable (drag to orbit, double-click or click `Reset view`
  to return to the default isometric angle). Arrow keys and space no longer
  scroll the embedding page, and links in level text stay inert instead of
  navigating away.
- **Custom level picker & controls.** Replaces the native `<select>` with a
  2-column chapter menu grouped across Chapters 0–5 with difficulty badges and
  solved checkmarks, flanked by previous/next buttons. Keyboard shortcuts:
  `R` resets, `N` / `→` and `P` / `←` change level, and `M` toggles sound.
- **Subtle procedural Web Audio SFX.** Tactile clicks and ticks for adding,
  removing, reordering, switching levels, and resetting, a soft miss cue when
  the output empties or all functions are used without solving, and a calm
  harmonic chime when solved (synthesized via Web Audio API with zero external
  audio assets).
- **Scores & progress HUD.** Displays solved count (`X / 25`) and score
  (`Easy 100 · Medium 200 · Hard 300`, up to `4,800 pts`), reporting newly
  earned totals to `window.OWA.score` (unit `pts`). A level only counts when it
  is seen unsolved and then solved, so saved solutions are never reported again
  on load.
- **Phone layout.** Narrow screens, and touch screens that are low, get a page
  at its real size instead of the scaled studio stage: the pipeline and the
  goal stay on top, the guide and the two lists scroll below. A tap adds or
  removes a function, holding one for a moment lets a thumb drag it. One media
  query switches it (`@phone` in `css/main.less`, `PHONE` in `owa/owa.js`).
- **Build.** `scripts/build-owa.sh` writes a static `dist/` (with
  `index.html` at its root). It compiles `css/main.less` with lessc and uses
  [`prebuilt/main.js`](prebuilt/README.md), the author's own build of this
  exact source, because PureScript 0.11.6 has no Apple Silicon binary. The
  `.purs` sources are unchanged; all edition changes live in `owa/owa.js`,
  `css/main.less` and `index.html`.

Third-party licences for the font and bundled libraries are listed in
[`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md).

## Local install

```sh
git clone https://github.com/sharkdp/cube-composer.git
cd cube-composer
npm install
bower install
gulp
```
If no errors occur, the game can now be played on a browser by opening `index.html`.

## Creating new levels

Levels are grouped into chapters. Each chapter has a dedicated file in the folder [`src/Levels/`](src/Levels/). To create a new chapter, you can copy one of the existing files, bump the chapter number and add it to the `allChapters` list in [`Levels.purs`](src/Levels.purs). Each chapter comes with a specific list of `transformers` (functions). As an example, we look at `map (Yellow ↦ Red)` in `Chapter0.purs`:
``` purescript
"replaceYbyR" :> {
    name: "map {Yellow}↦{Red}",
    function: replaceSingle Yellow Red
}
```
Here, `replaceYbyR` is an internal ID which is used to identify the transformer, `map {Yellow}↦{Red}` is the displayed name of the transformer (`{x}` will be replaced by a small cube of color `x`) and `replaceSingle Yellow Red` is the implementation of the transformer. The `function` field in the record has to be of type `Transformer`, where
``` purescript
type Stack = List Cube
type Wall = List Stack
type Transformer = Wall -> Wall
```
Consequently, a `Transformer` is a function that transforms a 2D array of cubes (`Wall`). Some basic transformers are given in [`Transformer.purs`](src/Transformer.purs).

Each level is given by a record like
``` purescript
"0.2" :-> {
  name: "Level title",
  help: Just "...",
  difficulty: Easy,
  initial: [[Yellow, Yellow, Red], [Yellow, Red], ...],
  target: [[Red], [Red], [Red], [Red], [Red], [Red]]
}
```
where `0.2` is the `Chapter.Level` ID of the level, `name` is the title of the puzzle, `help` is the help text shown in the right panel, difficulty is `Easy`, `Medium` or `Hard` and `initial :: Wall` and `target :: Wall` are the inital and target 2D arrays of cubes.

To view all levels with all shortest solutions for each (can be useful, among other things, to verify newly introduced levels can be solved as planned – and cannot be solved in another way which undermines their point):
```sh
gulp prod
node dist/cli.js
```

Please send a pull request if you would like to add your puzzles to the game.

## CI status
[![Build Status](https://img.shields.io/travis/sharkdp/cube-composer.svg?style=flat)](https://travis-ci.org/sharkdp/cube-composer)
