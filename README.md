# Overlap

**Play:** https://rachongg.github.io/Overlap/

A daily compound-word grid. Each cell needs one word that joins both its row and column headers
(FIRE· × SUN· → LIGHT: firelight, sunlight). Each word can be used only once.

## Files

| File | What it is |
|---|---|
| `index.html` | The page: its elements and dialogs. Loads everything below (needs a local server) |
| `styles.css` | How the page looks: colors, light and dark themes, layout |
| `game.js` | The page's behavior: the player's progress, drawing the grid, guesses, results, stats, admin mode |
| `engine.js` | The rules: answer checking, puzzle analysis, rarity and the daily generator. Used by both the game and the tools |
| `words.js` | Data: the curated compound and phrase list (the answer list) |
| `puzzles.js` | Data: hand-written grids for specific dates (launch week) |
| `locked.js` | Data: generated grids locked to dates by `tools/lock.js`. These never change. Any date not in either file is generated live |
| `overlap.html` | Same game as one file. Open it directly or send it around. Built by `node tools/bundle.js`, so don't edit it by hand |
| `favicon.svg` | The two-overlapping-O icon (also inlined in `index.html`) |
| `tools/bundle.js` | Run after any change: refreshes the version stamps in `index.html` and rebuilds `overlap.html` |
| `tools/check.js` | Puzzle-writing helper (see below) |
| `tools/lock.js` | Locks upcoming days (see below) |
| `tools/report.js` | Writes `PUZZLE_ANSWERS.md`: every dated puzzle's answers, compounds, alternatives and only-answer cells |
| `tools/export.js` | Writes `compounds.csv` and `COMPOUNDS.md`, the full list of accepted compounds, for review |
| `tools/load.js` | Shared by the tools: loads the word list, engine and puzzles into node |

`game.js`, `engine.js` and `styles.css` each start with a numbered table of contents.

## Rules as built

- **One puzzle per day.** The puzzle changes at local midnight, and the results show a countdown to the next one.
  Puzzles are identified by date, not number. If `puzzles.js` has a puzzle dated today, that one is used.
  Otherwise the generator builds one from the date. Everyone gets the same grid, with no server needed.
  For testing, add `?date=2026-11-21` to the URL to preview another day.

- **Attempts:** 6. Only a wrong word or a hint uses one; right answers are free. The game ends when every cell is solved or the attempts run out.
- **A miss uses an attempt.** The cell stays open, and the player is told which header failed.
- **Attempts indicator:** 6 hearts. Each miss or hint empties one, from the right. Right answers don't cost a heart.
- **Answers can't be repeated.** Typing a word that's already placed costs nothing; the message says where it is, and whether a cell needs it as its only answer.
- **A word only goes where it can.** If a word is the only answer for a cell, it can't be placed anywhere else. More generally, a correct word is refused if placing it would leave any other cell with no possible answer.
  The player is told why (*"FALL works here (snowfall, waterfall), but it can't be used here. It's the only answer for RAIN × FOOT."*) and doesn't use an attempt. So the puzzle can never reach a dead end.
  The answer review tags "only answer" cells and explains each trap ("FALL also fits here, but it's the only answer for RAIN × FOOT").
- **Any listed answer counts.** Solved cells are colored by rarity (no points):
  Common (green, the intended answer), Uncommon (blue, another everyday answer),
  Rare (purple, a less obvious word making two everyday compounds) and Ultra rare (gold, uses an unusual compound).
  Tapping the legend under the grid opens the rarity guide.
  Rarity is estimated from the word list (`OverlapEngine.rarity`). With real players, swap it for the share of players who gave each answer.
- **Taking a word out.** Select a solved cell and tap the trash icon in its corner to empty it and use that word somewhere else. It's free (no attempt), and it can't strand a cell since it only frees up options.
- **Hints.** With a cell selected, Hint reveals one more letter of a word that fits there (`F _ _ _`, then `F A _ _`), for 1 attempt each.
  It never shows the whole word and can't spend your last attempt. The hinted word is always one that can legally go there, preferring the intended answer. The share card notes how many hints were used.
- **Dictionary definitions.** After the game, 📖 Define next to each row in the answer review shows both compounds' definitions from Wiktionary, with a link to the full entry. The other words listed there can be tapped too. Nothing is defined during play, so it can't give answers away.
  Looked up only when tapped (just the compound, e.g. "snowfall", is sent to Wiktionary) and cached for the session. If Wiktionary is busy, it says so and the next tap tries again.
- **Direction marker:** `SUN·` means the header comes first, and `·BALL` means it comes last.
- **Stats and streaks:** after each puzzle, and from the chart button in the header: played, win %, current and best streak, and a chart of words found per game (e.g. 9/9, 7/9).
  Only the real day's puzzle counts, so admin previews don't. Stats are stored in each player's browser.
- **Share card:** 🟩 solved on the first try, 🟨 took more than one try, ⬜ unsolved. A last line counts rare finds, e.g. `🔵 1 uncommon · 🟣 2 rare · ✨ 1 ultra rare`.

## Writing puzzles

```bash
node tools/check.js explore SEA,SNOW,RAIN WATER,AIR,STAR    # candidates for a draft grid (^BALL = header after)
node tools/check.js                                         # validate every puzzle in puzzles.js
```

The checker confirms that the answer key is valid and has no repeated words. It also counts the full solutions and lists the trap cells.
A good method: look for cells with only one candidate. Those force a chain of answers, and the most obvious word at the start of that chain becomes the trap.
Wednesday #13 is built this way. RAIN×STAR can only be FALL, so the snowfall/waterfall reflex costs you.
Fewer total solutions makes a tighter, harder grid.

## Admin mode

To turn it on, tap the Overlap logo 5 times, or add `?admin` to the URL. It stays on until you press Exit.
- Go to any puzzle by date (picker or ‹ › buttons). Today jumps back.
- Show answers puts the answer key in every open cell, with a count of other accepted answers.
- The stats line shows whether the puzzle is hand-written or generated, its number of full solutions, its one-answer cells and its trap cells.
- Progress is saved separately for each date, so you can play past or future puzzles.

This is a testing tool, not a lock. The answers are in the page code, so a determined player could find them either way.

## Daily generator

Every day is the same format: a 3×3 grid with the headers first (SNOW + BALL). There are no weekday themes; difficulty just varies naturally from grid to grid.
Each day gets a word-play title ("Common Ground", "Missing Link"…) from a list in `game.js`, picked by date. A title is skipped if any of its words is that day's header or answer, so it never gives anything away.
Each grid needs at least 4 full solutions, so it's always fair.

The answer key only uses common compounds. Entries tagged `?` in `words.js` (starfall, sea fish) still count when a player guesses them, but they're never the intended answer.
Short filler words (UP, OUT, OVER) are never answers or headers.

```bash
node tools/check.js generate 2026-11-16 14    # preview two weeks of generated grids with difficulty stats
```

### Locking upcoming days

```bash
node tools/lock.js                  # lock the next 60 days from today
node tools/lock.js 2027-01-09 30    # lock 30 days from Jan 9
```

Locked days are saved in `locked.js` and never change, even if `words.js` changes later. Only unlocked dates are re-rolled by word-list edits.
Days are generated in order. Each one avoids headers from the past 7 days and answers from the past 2. If that's too strict for a given day, the window shrinks.
Nov 10, 2026 – Jan 8, 2027 is currently locked. Run the tool again before then, then rebuild with `node tools/bundle.js`.

## Reviewing the word list

`COMPOUNDS.md` (readable on GitHub) and `compounds.csv` (for a spreadsheet) list every accepted compound under both of its words.
To fix one, edit the `REVIEW` section near the bottom of `words.js`:
- `remove`: not a real everyday compound, a brand name, or a fragment like CRAN-berry
- `phrase`: shown as two words (best man)
- `closed`: shown as one word (tailwind)
- `obscure`: accepted as a guess, never the intended answer

Then run `node tools/check.js --quiet`. If any locked days break, re-lock them with `node tools/lock.js <first broken date> <days> --force`. Finally run `node tools/export.js` and `node tools/bundle.js`.

## Open questions — current answers

- **Name:** Overlap is still the working name. The logo uses two overlapping O's.
- **Answer list:** `words.js` is hand-curated in both directions (`PRE` = header + word, `POST` = word + header).
  `~word` marks a two-word phrase (fire drill). To handle disputes, log rejected guesses and review the most common ones each week.
  If a rejected guess is reasonable, add it to the list. Because the engine accepts anything on the list, adding a word never breaks the answer key.
- **Rarity scoring:** built as an estimate from the word list. True rarity (like Immaculate Grid's) needs a backend that counts answers across players.
