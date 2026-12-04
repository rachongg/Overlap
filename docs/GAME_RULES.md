# Game rules

How the game behaves for players, as currently built. For how the code implements it, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Rules

- **One puzzle per day.** The puzzle changes at local midnight, and the results show a countdown to the next one.
  Puzzles are identified by date, not number. If `data/puzzles.js` or `data/locked.js` has a puzzle dated today, that one is used.
  Otherwise the generator builds one from the date. Everyone gets the same grid, with no server needed.
  For testing, add `?date=2026-11-21` to the URL to preview another day.

- **Attempts:** 6. Only a wrong word or a hint uses one; right answers are free. The game ends when every cell is solved or the attempts run out.
- **A miss uses an attempt.** The cell stays open, and the player is told which header failed.
- **Attempts indicator:** 6 hearts. Each miss or hint empties one, from the right. Right answers don't cost a heart.
- **Answers can't be repeated.** Typing a word that's already placed costs nothing; the message says where it is, and whether a cell needs it as its only answer.
- **A word only goes where it can.** If a word is the only answer for a cell, it can't be placed anywhere else. More generally, a correct word is refused if placing it would leave any other cell with no possible answer.
  The player is told why (*"FALL works here (snowfall, waterfall), but it can't be used here. It's the only answer for RAIN × FOOT."*) and doesn't use an attempt. So the puzzle can never reach a dead end.
  The answer review tags "only answer" cells and explains each trap ("FALL also fits here, but it's the only answer for RAIN × FOOT").
- **Any listed answer counts.** Solved cells are green, or yellow if a hint was used there.
- **Rarity** (no points) shows in the message after a right answer and in the answer review:
  Common (the intended answer), Uncommon (another everyday answer),
  Rare (a less obvious word making two everyday compounds) and Ultra rare (uses an unusual compound).
  The rarity guide opens from More tips in How to play.
  Rarity is estimated from the word list (`OverlapEngine.rarity` in `src/engine.js`). With real players, swap it for the share of players who gave each answer.
- **Taking a word out.** Select a solved cell and tap the trash icon in its corner to empty it and use that word somewhere else. It's free (no attempt), and it can't strand a cell since it only frees up options.
- **Hints.** With a cell selected, Hint reveals one more letter of a word that fits there (`F _ _ _`, then `F A _ _`), for 1 attempt each.
  It never shows the whole word and can't spend your last attempt. The hinted word is always one that can legally go there, preferring the intended answer. The share card notes how many hints were used.
- **Dictionary definitions.** After the game, 📖 Define next to each row in the answer review shows both compounds' definitions from Wiktionary, with a link to the full entry. The other words listed there can be tapped too. Nothing is defined during play, so it can't give answers away.
  Looked up only when tapped (just the compound, e.g. "snowfall", is sent to Wiktionary) and cached for the session. If Wiktionary is busy, it says so and the next tap tries again.
- **Direction marker:** `SUN·` means the header comes first, and `·BALL` means it comes last.
- **Stats and streaks:** after each puzzle, and from the chart button in the header: played, win %, current and best streak, and a chart of words found per game (e.g. 9/9, 7/9).
  Only the real day's puzzle counts, so admin previews don't. Stats are stored in each player's browser.
- **Share card:** 🟩 solved, 🟨 solved with a hint, ⬜ unsolved.
- **Timer:** counts up while playing, pauses when the page is hidden or a dialog is open, and is saved with the progress.
- **Typing:** letters go straight into the selected square.

## Admin mode

To turn it on, tap the Overlap logo 5 times, or add `?admin` to the URL. It stays on until you press Exit.
- Go to any puzzle by date (picker or ‹ › buttons). Today jumps back.
- Show answers puts the answer key in every open cell, with a count of other accepted answers.
- The stats line shows whether the puzzle is hand-written or generated, its number of full solutions, its one-answer cells and its trap cells.
- Progress is saved separately for each date, so you can play past or future puzzles.

This is a testing tool, not a lock. The answers are in the page code, so a determined player could find them either way.

## Open product questions

- **Name:** Overlap is still the working name. The logo uses two overlapping O's.
- **Answer list:** `data/words.js` is built from `data/compounds.csv` by `npm run words`.
  `~word` marks a two-word phrase (fire drill). To handle disputes, log rejected guesses and review the most common ones each week.
  If a rejected guess is reasonable, add it to the list. Because the engine accepts anything on the list, adding a word never breaks the answer key.
- **Rarity scoring:** built as an estimate from the word list. True rarity (like Immaculate Grid's) needs a backend that counts answers across players.
