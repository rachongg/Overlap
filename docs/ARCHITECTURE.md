# Architecture

Overlap is a static site with no backend, no framework and no dependencies. The browser loads
plain scripts in order, and the node tools load the same files, so the game and the tools
always run the same rules.

## The pieces

```
              data/words.js ──┐
            data/puzzles.js ──┤
             data/locked.js ──┤   plain browser scripts,
              src/engine.js ──┤   each defines one global,
               src/dates.js ──┤   no DOM
               src/state.js ──┤
               src/stats.js ──┤
              src/titles.js ──┘
                    │
       ┌────────────┴──────────────┐
       ▼                           ▼
  src/storage.js              tools/load.js
  src/dictionary.js           (node: runs the same files in a vm sandbox)
  src/game.js                      │
  (the page, in the browser)       ├── tools/check.js    validate / explore / preview puzzles
                                   ├── tools/lock.js     write data/locked.js
                                   ├── tools/report.js   write reports/PUZZLE_ANSWERS.md
                                   ├── tools/export.js   write reports/COMPOUNDS.md, compounds.csv
                                   └── test/*.test.js    npm test
```

| Layer | Files | Knows about the page? |
|---|---|---|
| Data | `data/words.js`, `data/puzzles.js`, `data/locked.js` | No. Each file only assigns one global (`OVERLAP_WORDS`, `OVERLAP_PUZZLES`, `OVERLAP_LOCKED`) |
| Rules | `src/engine.js` | No. Pure functions over words and puzzles, exposed as the global `OverlapEngine` (and `module.exports` in node) |
| Model | `src/state.js`, `src/stats.js`, `src/titles.js`, `src/dates.js` | No. One game's moves, streaks, titles, dates. Globals `OverlapState`, `OverlapStats`, `OverlapTitles`, `OverlapDates` |
| Browser I/O | `src/storage.js`, `src/dictionary.js` | No DOM, but need `localStorage` / `fetch`. Globals `OverlapStorage`, `OverlapDictionary` |
| Page | `index.html`, `src/game.js`, `src/styles.css` | Yes. All DOM code lives in `game.js` |
| Tools | `tools/*.js`, `test/` | No. Node scripts for authoring, reports and checks |

There are no ES modules or imports, so the page works from GitHub Pages and as a single file.
Load order in `index.html` matters: data, engine, model, browser I/O, then `game.js` last.
Each new script needs a `<script>` tag there, and in `tools/load.js` if it has no browser-only code.

## How a day's puzzle is chosen

All in local time, so the puzzle changes at each player's midnight.

1. `game.js` works out the date: today, or `?date=YYYY-MM-DD` / admin mode for previews.
2. `puzzleFor(date)` takes the first match from `data/puzzles.js`, then `data/locked.js`.
3. With no match, `OverlapEngine.generate(date)` builds one. The generator's random numbers are
   seeded from the date, so every player gets the same grid without a server.

Locked days exist because editing `data/words.js` changes what the generator produces for
every unlocked date. Locking freezes upcoming days so a word-list fix can't change a puzzle
people have already played. See [PUZZLES.md](PUZZLES.md).

## The engine (`src/engine.js`)

`build(words)` must be called once before anything else. It turns the word list into an index
of compounds (`"SUN|LIGHT" -> { display: "sunlight", common: true }`) plus per-header partner sets.

| Function | Purpose |
|---|---|
| `compound(header, word)` | The compound's display form, or `null`. This is how a guess is judged |
| `candidates(rowHeader, colHeader)` | Every word accepted in a cell |
| `analyse(puzzle, limit)` | Per-cell candidates, full-solution count, one-answer cells, traps, and `problems` (empty when valid) |
| `rarity(row, col, word, key)` | `common` / `uncommon` / `rare` / `ultra`. An estimate from the word list |
| `generate(date, opts)` | The deterministic daily grid. `opts.avoid` is used by `tools/lock.js` to avoid recent words |

The file opens with a vocabulary (header, compound, candidate, answer key…) and a numbered
table of contents. **Changing the order in which the generator draws random numbers changes
every unlocked puzzle**, so check `node tools/check.js generate` before and after editing it.

## The model (`src/state.js`)

`OverlapState.create(engine, puzzle, savedProgress)` returns one game: the puzzle, the player's
`progress` (the object saved to storage), and every rule about moves. It never touches the page.
Moves return an outcome and `game.js` decides what to show for it:

| Move | Returns |
|---|---|
| `guess(cell, word)` | `{ type }`: `hit` or `miss` (state changed), or `used` / `retried` / `stranded` / `empty` (free, nothing changed) |
| `useHint(cell)` | The hint `{ word, shown }`, or `null` if not allowed |
| `takeOut(cell)` | The word removed, or `null` |

`wouldStrand(cell, word)` is the check that stops a right word going somewhere that would leave
another cell with no possible answer (a bipartite matching over the remaining words).

`src/stats.js` turns the saved results into the stats panel (streaks, win %, the words-found chart);
`src/titles.js` picks the daily title. Both are tested in `test/stats.test.js`, the game rules in `test/state.test.js`.

## The page (`src/game.js`)

One function scope, organised into numbered sections listed at the top of the file:
setup, date, page state, moves, rendering, results, stats, dialogs, admin, event wiring, start.

The page keeps only what's about the screen: the `game` on screen, the `selected` cell and admin mode.
Rendering functions rebuild their part of the page from that (`renderGrid`, `renderEntry`,
`renderStatus`, `renderResults`); event handlers call a move on `game`, save `game.progress`,
and call the renderers.

### Browser storage

Everything is in `localStorage`, per browser, and every access is wrapped in `try/catch`
so a private window or blocked storage just starts fresh.

| Key | Holds |
|---|---|
| `overlap:<date>:<headers>` | Progress on one puzzle. Includes the headers so a corrected puzzle starts fresh |
| `overlap:stats` | `{ days: { "2026-11-21": { … } } }`, recorded for the real day's puzzle only |
| `overlap:theme` | `"dark"` or `"light"`. Read by a small inline script in `index.html` before first paint |
| `overlap:admin` | Admin mode on or off |
| `overlap:seenHelp` | Whether How to play has been shown |

### Outside requests

- **Google Fonts** for the two typefaces.
- **Wiktionary** (`en.wiktionary.org/api/rest_v1/page/definition/…`), only after the game is
  over and only when a player taps 📖 Define. Just the compound is sent. Results are cached for the session.

Nothing else leaves the browser. There is no analytics and no account.

### Admin mode

`?admin` or five taps on the logo. It's a testing convenience, not access control: the
answers are in the page source either way. Details in [GAME_RULES.md](GAME_RULES.md#admin-mode).

## Build and deploy

There is no compile step. `npm run build` (`tools/bundle.js`) does two things:

1. Adds a content hash to each script and stylesheet link in `index.html` (`src/game.js?v=1a2b3c4d`).
   GitHub Pages lets browsers cache files for 10 minutes, so the stamp makes sure players
   never mix an old file with a new one.
2. Writes `overlap.html`, the whole game inlined into one file that opens without a server.

Both outputs are committed. GitHub Pages serves the `main` branch as-is, so pushing to `main` deploys.
CI (`.github/workflows/ci.yml`) runs the tests and puzzle check, and fails if the build output is stale.

## Known limits

- **No backend**, so rarity is estimated from the word list rather than from what players answered,
  and stats live in one browser.
- **Answers are public.** They're in the page source and in `reports/PUZZLE_ANSWERS.md`.
- **Locked days run out.** `data/locked.js` covers a fixed range (see [PUZZLES.md](PUZZLES.md#locking-upcoming-days)).
  After that, days are generated live, which still works but can change if the word list changes.
- **No browser tests.** `npm test` covers the engine, the game rules, stats, titles and the puzzle data.
  Only `game.js` (drawing and wiring) is checked by hand.
