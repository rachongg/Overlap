# Overlap

**Play:** https://rachongg.github.io/Overlap/

A daily compound-word grid. Each cell needs one word that joins both its row and column headers
(FIRE· × SUN· → LIGHT: firelight, sunlight). Each word can be used only once.

A static site: plain HTML, CSS and JavaScript, no framework, no backend, no dependencies.

## Quick start

Needs [Node.js](https://nodejs.org) 18 or later. There is nothing to install.

```bash
npm start          # play locally at http://127.0.0.1:4317/
npm test           # engine and puzzle-data tests
npm run check      # validate every dated puzzle
npm run build      # refresh version stamps in index.html and rebuild overlap.html
```

Run `npm run build` after changing anything in `src/` or `data/`, and commit its output.
CI fails if you forget.

## Project layout

```
index.html          The page: elements and dialogs. Entry point served by GitHub Pages
overlap.html        The whole game in one file (built, don't edit). Opens without a server

src/
  engine.js         The rules: answer checking, puzzle analysis, daily generator.
                    No page code, so the tools run it too
  state.js          One game: guesses, hints, attempts, sharing. No page code, tested in node
  stats.js          Streaks and the words-found chart. No page code
  titles.js         The daily title. No page code
  dates.js          ISO date helpers. No page code
  storage.js        localStorage, failing quietly
  dictionary.js     Wiktionary lookups for 📖 Define
  game.js           The page: drawing, clicks and keys, dialogs, admin mode
  styles.css        Colors, light and dark themes, layout

data/
  compounds.csv     The word list, from the Overlap Words Google Sheet
  words.js          The game's copy of that list, built by `npm run words`
  puzzles.js        Hand-written puzzles for specific dates
  locked.js         Generated puzzles frozen to dates by `npm run lock`
  not-compounds.txt Bank word + header pairs looked up and not found, written by `npm run verify`

tools/              Node scripts (see the table below)
test/               `npm test`
reports/            Generated review files: every compound, every dated puzzle's answers
docs/               Architecture, game rules, puzzle authoring
```

`src/engine.js`, `src/state.js`, `src/game.js` and `src/styles.css` each start with a numbered table of contents.

## Commands

| Command | What it does |
|---|---|
| `npm start` | Serve the game locally (`tools/serve.js`). `index.html` needs a server; `overlap.html` doesn't |
| `npm test` | Unit tests for the engine, plus validity checks on every dated puzzle and the next 30 generated days |
| `npm run words` | Rebuild `data/words.js` from `data/compounds.csv` (`tools/words.js`) |
| `npm run check` | Validate every dated puzzle, and make sure every bank word was checked against every header. `node tools/check.js` without `--quiet` prints full detail |
| `npm run verify` | Look up every unchecked bank word + header pair in Wiktionary. Real compounds are added as obscure (free bonus words); the rest go in `data/not-compounds.txt` (`tools/verify.js`). Run after `npm run lock` |
| `npm run build` | Version-stamp the files linked from `index.html` and rebuild `overlap.html` (`tools/bundle.js`) |
| `npm run lock` | Freeze the next 60 days' puzzles into `data/locked.js` (`tools/lock.js`) |
| `npm run reports` | Regenerate everything in `reports/` (`tools/report.js`, `tools/export.js`) |
| `node tools/check.js explore A,B,C X,Y,Z` | Candidate words for every cell of a draft grid |
| `node tools/check.js generate 2027-01-09 14` | Preview generated puzzles for a range of dates |

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the files fit together, how a day's puzzle is chosen, storage, build and deploy, known limits
- [docs/GAME_RULES.md](docs/GAME_RULES.md): how the game behaves for players, and admin mode
- [docs/PUZZLES.md](docs/PUZZLES.md): writing puzzles, the generator, locking days, reviewing the word list

## Deploying

GitHub Pages serves the `main` branch as-is, so pushing to `main` publishes the site.
Add `?date=2026-12-25` to preview another day, or `?admin` for admin mode.
