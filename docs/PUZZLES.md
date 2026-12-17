# Puzzles and the word list

Where each day's puzzle comes from, and the tools for writing, locking and reviewing puzzles.

A date's puzzle is chosen in this order:

1. A hand-written puzzle for that date in `data/puzzles.js`
2. A locked puzzle for that date in `data/locked.js` (made by `npm run lock`)
3. Otherwise, generated live in the browser from the date by `OverlapEngine.generate` in `src/engine.js`

## Writing puzzles by hand

Hand-written puzzles go in `data/puzzles.js`, keyed by date. They take priority over locked and generated puzzles.

```bash
node tools/check.js explore SEA,SNOW,RAIN WATER,AIR,STAR    # candidates for a draft grid (^BALL = header after)
npm run check                                              # validate every dated puzzle (quiet: only prints problems)
node tools/check.js                                         # the same, with full detail per puzzle
```

The checker confirms that the answer key is valid and has no repeated words. It also counts the full solutions and lists the trap cells.
A good method: look for cells with only one candidate. Those force a chain of answers, and the most obvious word at the start of that chain becomes the trap.
For example, if RAIN×STAR can only be FALL, the snowfall/waterfall reflex elsewhere in the grid costs you.
Fewer total solutions makes a tighter, harder grid.

## Daily generator

Every day is the same format: a 3×3 grid with the headers first (SNOW + BALL). There are no weekday themes; difficulty just varies naturally from grid to grid.
Each day gets a word-play title ("Common Ground", "Missing Link"…) from a list in `src/titles.js`, picked by date. A title is skipped if any of its words is that day's header or answer, so it never gives anything away.
Each grid needs at least 4 full solutions, so it's always fair.

The answer key only uses common compounds. Entries tagged `?` in `data/words.js` (starfall, sea fish) still count when a player guesses them, but they're never the intended answer.
Short filler words (UP, OUT, OVER) are never answers or headers.

```bash
node tools/check.js generate 2026-11-16 14    # preview two weeks of generated grids with difficulty stats
```

### Locking upcoming days

```bash
npm run lock                        # lock the next 60 days from today
node tools/lock.js 2027-01-09 30    # lock 30 days from Jan 9
```

Locked days are saved in `data/locked.js` and never change, even if `data/words.js` changes later. Only unlocked dates are re-rolled by word-list edits.
Days are generated in order. Each one avoids headers from the past 7 days and answers from the past 2. If that's too strict for a given day, the window shrinks.
Nov 10, 2026 – Jan 31, 2027 is currently locked. Dec 3 – Jan 31 was built as one set: no word (header or answer) comes back within 7 days, any two boards share at most 2 headers, and no word repeats inside a board. Run the tool again before then, then `npm run verify` (so every bank word is checked against every header in the new days), then rebuild with `npm run build`.

## Reviewing the word list

`reports/COMPOUNDS.md` (readable on GitHub) and `reports/compounds.csv` (for a spreadsheet) list every accepted compound under both of its words.
To fix one, change its row in `data/compounds.csv` (a download of the `overlap_compounds` tab of the Overlap Words Google Sheet):
- `status`: `common`, `obscure` (accepted as a guess, never the intended answer), `suggested` (treated as common) or `banned` (left out)
- `spacing`: `open` for two words (best man), `closed` for one word (tailwind). Change `compound` to match

Then run `npm run words` to rebuild `data/words.js`. Edits made straight to `words.js` are overwritten.

Then run `npm run check`. If any locked days break, re-lock them with `node tools/lock.js <first broken date> <days> --force`. Finally run `npm run reports` and `npm run build`.
