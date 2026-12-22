# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Bigger Galactic War is a small client mod for Planetary Annihilation and
Planetary Annihilation: TITANS. It adds four galaxy sizes beyond the base game's
five (VAST/GIGANTIC/RIDICULOUS/MARATHON), unlocks the larger star system
templates the base game ships but never uses, and centres/zooms the galaxy map on
the player when a war is opened.

It ships as plain JS loaded by the game's embedded Chrome 40, with no build step
and no bundler. The whole mod is four JS files plus `modinfo.json`; the rest of
the repo is tooling, tests, and docs.

The base game install (a `media` folder under Steam's `.../Planetary Annihilation
Titans/`) is not part of this repo and lives at a different path on every
contributor's machine. If it's set up as an additional workspace root it will
appear in the "Additional working directories" list at the start of the session,
and its own `CLAUDE.md` identifies it. Treat it as read-only reference — it is the
only way to see what the two shadowed files looked like before this mod copied
them, and where `gw_balance.js`, `template-loader.js` and `gw_play.js` (the code
this mod hooks into) live. Never edit anything there.

## Commands

```bash
npm ci                  # install pinned tooling (only needed once / after deps change)
npm run lint:js         # eslint .
npm run format:check    # prettier --check .
npm run format:write    # prettier --write .
npm test                # node --test
npm run test:coverage   # the tests, failing under 80% line coverage of ui/mods/**
npm run verify          # lint:js + format:check + test:coverage
```

Dev dependencies float on minor releases (`^`), so `npm ci` reproduces the
lockfile while `npm update` picks up minor/patch bumps. `lodash` is pinned at
3.9.3, the version PA ships. `.github/workflows/ci.yml` runs `npm run verify` on
every pull request and on pushes to `develop` and `master`.

`.prettierrc` pins `trailingComma: "es5"` — Prettier's own default (`"all"`) emits
trailing commas in function calls, which is ES2017 syntax that PA's Chrome 40
cannot parse, so this setting is a runtime requirement rather than a style
preference. `endOfLine: "auto"` is there because the repo checks out CRLF on
Windows under `.gitattributes`' `text=auto`.

## Testing

[scripts/lib/scene-loader.js](scripts/lib/scene-loader.js) runs the shipped files
unchanged, each test in its own global scope with lodash 3.9.3 and fakes for the
engine globals. `test/scenes.test.js` runs `size.js` and `zoom.js` as their scenes
do, against copies of the stock `#game-size` options and `gw_balance.js` arrays.
`test/templates.test.js` loads the two star system templates as RequireJS does,
so a template module whose value is not a list of groups fails (#9), and checks
the `Players` bands and radius caps described below. The templates are data, so
the coverage floor counts only the scene scripts under `ui/mods/`. Objects a script builds
belong to that scope's realm: pass them through `plain()` before
`assert.deepEqual`.

The tests cannot see the base game, so check in game as well: install the mod as a
client mod, start a new Galactic War, and check the size dropdown plus the
generated systems. A classic war (`--no-content`) uses `pa-normal.js`.

## Architecture

### Entry points

`modinfo.json`'s `scenes` block is the real entry-point list — the game loads
exactly the `coui://` files named there, per scene:

- `gw_start` → `ui/mods/com.pa.quitch.biggergw/size.js`
- `gw_play` → `ui/mods/com.pa.quitch.biggergw/zoom.js`

Anything not listed there reaches the game only by file shadowing (below). Both
scene files are a bare `try`/`catch` at file top level that logs the error and its
JSON to the console rather than letting an exception escape into the scene.

### Galaxy sizes are index-aligned across three places

`size.js` appends four `<option>`s to the base game's `#game-size` select with
values 5–8, re-runs `locTree()` over the select so the new labels get localised,
then `requireGW(["shared/gw_balance"])` and pushes onto two parallel arrays on the
returned module:

- `balance.numberOfSystems` — base ships `[18, 24, 36, 54, 78]` (indices 0–4 =
  SMALL…UBER in `gw_start.html`); this mod pushes `108, 144, 186, 234`.
- `balance.galaxySizeDiffMod` — base ships `[1.25, 1.2, 1.15, 1.1, 1.0]`, a
  descending difficulty ramp; this mod continues it with `0.95, 0.9, 0.85, 0.8`.

The dropdown `value` is the index into both arrays, so the three lists must be
appended to in the same order and kept the same length. Base-game cards read
`GW.balance.numberOfSystems[n]` by index for size-scaled effects, so inserting
rather than appending would silently rebalance the base game.

### Shadowed star system templates

`ui/main/game/galactic_war/shared/js/systems/pa-normal.js` and `titans-normal.js`
override base-game files at the identical relative path. They are full copies, not
diffs — any future base-game change to the parts this mod didn't touch is silently
lost until someone re-syncs them by hand. Only two things actually differ from the
base files (everything else is Prettier reformatting):

1. **`Players` bands.** Base ships four template groups per file, but the last two
   are banded `[0, 0]` and can never match, so their (larger) systems are dead
   data. This mod re-bands all four to `[0,2] / [3,3] / [4,4] / [5,40]` to bring
   them into play, the fourth in co-op only (below). `template-loader.js` picks a group with `_.find` — first match
   wins — so keep the bands ascending and non-overlapping. `gw_galaxy.js` derives
   a system's player count from how deep it sits in the galaxy
   (`Math.floor(starPct * 2.25 + 2)`), plus a co-op bonus of one per extra human
   player, so a higher `Players` band means "appears deeper into the galaxy", not
   "more human players". A solo war only produces counts 2, 3 and 4, so the fourth
   group (the largest systems) is co-op only by design.
2. **Planet radius caps.** Solid-planet `Radius` upper bounds were pulled down to
   800 (`[900,1000]` → `[700,800]`, `[800,1000]` → `[650,750]`) because huge
   planets are slow to generate. The `Radius: [1500, 1500]` entries are gas giants
   (`Biomes: ["gas"]`) and are intentionally left alone.

Both files must keep a factory. RequireJS reads a lone array passed to `define` as
a dependency list, not a value, so `define([ ...templates... ]);` makes the module
`undefined` and leaves classic wars with no templates (#9). `pa-normal.js` uses the
base file's `define([], function () { return [...]; })`, and `titans-normal.js` uses
`define([dep], function (...))` because it depends on `systems/planets` for its
`fromRandomList` planet pools. Both dropped the base file's `// !LOCNS:galactic_war`
translation marker.

### Galaxy view fix

`zoom.js` runs inside `_.defer` (so it lands after `gw_play`'s own view-model
setup) and calls `model.galaxy.zoom(Math.max(model.galaxy.zoom(),
model.galaxy.minZoom()))` then `model.centerOnPlayer()`. `galaxy.zoom`/`minZoom`
and `centerOnPlayer` are Knockout observables/functions the base `gw_play.js`
assigns onto `self`, which is what makes them reachable from a scene script at all
— this is the general pattern for touching base-game behaviour without shadowing a
file, and shadowing should stay a last resort.

## Conventions

- Shipped code must run on PA's embedded Chrome 40. `eslint.config.mjs` sets
  `ecmaVersion: 6` with a comment noting only partial ES6 support — in practice
  write ES5, and assume the globals declared there (`requireGW`, `locTree`,
  `model`, `_`, plus browser/jQuery/AMD).
- `curly: ["error", "all"]` is the one rule added on top of `js/recommended`.
- The `eslint-plugin-lodash` `v3` rules apply to `ui/**` only (`_` is a PA runtime
  global). Every non-`prefer-*` rule is on; of the `prefer-*` rules only
  `prefer-get`, `prefer-includes`, and `prefer-startswith` are kept, where the
  lodash method stands in for a post-ES5 feature Chrome 40 lacks. ESLint is held at
  9.x because that plugin calls `context.getSourceCode`, which ESLint 10 removed,
  and `eslint-plugin-es-x` is held at 9.x for the same reason (its 10.x needs
  ESLint >= 10.6).
- Prettier is applied to the whole repo including the shadowed system files
  (that reformatting is already committed — don't revert it, and don't mistake it
  for a behavioural change when diffing against the base game).
- `develop` is the default and working branch; `master` carries releases. The
  develop-branch `modinfo.json` deliberately uses the DEV identity
  (`com.pa.quitch.biggergw-dev`, display name suffixed `DEV`) so it can be installed
  alongside the released mod; the released `modinfo.json` on `master` has the plain
  identifier and display name. Every other field, `version` included, is the same on
  both branches. A release is a CHANGELOG entry, the `modinfo.json` version/build/date
  bump, and a `vX.Y.Z` tag.
- SonarCloud analyses this project (`Quitch_Bigger-Galactic-War`, org `quitch`) via
  automatic analysis. `.sonarcloud.properties` holds only `sonar.cpd.exclusions`
  for the two system templates: they are data that repeat each other, so any edit
  to them counted as new duplication and failed the gate. `6a568f4` removed the
  file's old `sonar.projectVersion`; don't add it back. Don't try to run the Sonar CLI.
