# Game rules

How the game behaves for players, as currently built. For how the code implements it, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Rules

- **One puzzle per day.** The puzzle changes at local midnight, and the results show a countdown to the next one.
  Puzzles are identified by date, not number. If `data/puzzles.js` or `data/locked.js` has a puzzle dated today, that one is used.
  Otherwise the generator builds one from the date. Everyone gets the same grid, with no server needed.
  For testing, add `?date=2026-11-21` to the URL to preview another day.

- **Attempts:** 6. Only a wrong word or a hint uses one; right answers are free. The game ends when every cell is solved or the attempts run out.
- **A miss uses an attempt.** The cell stays open, and the player is told which header failed.
- **Attempts indicator:** 6 pink dots. Each miss or hint empties one, from the right. Right answers don't cost one.
- **Answers can't be repeated.** Typing a word that's already placed costs nothing; the message says where it is, and whether a cell needs it as its only answer.
- **A word only goes where it can.** If a word is the only answer for a cell, it can't be placed anywhere else. More generally, a correct word is refused if placing it would leave any other cell with no possible answer.
  The player is told why (*"FALL works here (snowfall, waterfall), but it can't be used here. It's the only answer for RAIN × FOOT."*) and doesn't use an attempt. So the puzzle can never reach a dead end.
  The answer review lists every cell with a dot (green solved, yellow hint, empty missed), other words that also work, and each trap ("FALL fits too, but RAIN × FOOT needs it").
- **Only word-bank words count.** This is the same in Easy and Hard (where the bank is hidden). Solved cells are green, or yellow if a hint was used there.
- **Bonus words.** A word that fits both headers but isn't in the word bank is a bonus word. It doesn't fill the square and
  doesn't use an attempt. A gold card at the top says "✨ Bonus word: SET" with its two compounds; it stays until its ✕ is
  tapped or the next guess. Each bonus word counts once per game. The results show a gold "✨ 2 bonus words SET, LINE"
  pill under the score, and the share card adds "· ✨2" to its first line. Bonus words don't change the score, streak or stats.
- **Solved words stay put.** Once a word is placed, it stays in its square for the rest of the game.
- **Hints (Hard mode only).** Easy has the word bank instead, so the Hint button only shows in Hard. With a cell selected, Hint reveals one more letter of a word that fits there (`F _ _ _`, then `F A _ _`), for 1 attempt each.
  It never shows the whole word and can't spend your last attempt. The hinted word is always one that can legally go there, preferring the intended answer. The share card notes how many hints were used.
- **Easy and Hard.** A "Hard mode" on/off switch in the menu switches between Easy (the default: word bank shown) and Hard
  (no word bank). The choice is remembered. The share card says which mode was played; a game counts
  as Hard only if every guess was made in Hard, so switching to Hard mid-game keeps that game Easy (a toast says so).
- **Word bank (Easy mode).** 24 words: today's 9 answers, up to 6 other everyday words that also fit a square (so a square
  can have more than one right word), and near-misses for the rest (a word that makes an everyday compound with one
  header but fits no square). The bank is the full list of words that count. Free.
  On a computer it's a column beside the board (8 rows of 3); its header collapses and opens it, and the choice is
  remembered. Typing still works. On a phone, Easy has no keyboard: the bank sits in the keyboard's place, 6 rows of 4.
  Hard has the keyboard and no bank. In a small computer window, a Words button by the timer opens it as a sheet
  from the bottom; picking a word closes it.
  Tapping a word types it into the selected square. Words already on the board are crossed out and can't be tapped;
  words already guessed in the selected square are crossed out with a dashed border.
- **Streaks.** The results panel shows "🔥 N-day streak" under the score. If you have a streak and haven't finished
  today's puzzle, a toast reminds you once a day. The copied result adds the streak (when 2+ days) and the site address.
- **Stats by mode.** The stats panel has All / Easy / Hard tabs. Each day remembers which mode it was played in
  (days from before modes count as Easy).
- **Definitions.** Tapping a solved square opens a card with both compounds' definitions. Once a game ends, every square
  opens its card, including the answers you missed.
- **Already guessed.** Typing a word you already missed in that square shows "You already guessed WORD here." before you press Guess.
  Guessing it again is free.
- **Dictionary definitions.** After the game, the book icon on each row of the answer review (or tapping any word in it) shows both compounds' definitions from Wiktionary, with a link to the full entry. The other words listed there can be tapped too. During play only words you've already solved can be looked up, so it can't give answers away.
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
