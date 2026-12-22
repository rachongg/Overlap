// Overlap — the state of one game.
//
// The model behind the page: one puzzle plus the player's progress in it, and every rule
// about moves (guessing, hints, taking a word back out, when the game is over). Pure: no DOM,
// no storage, no messages. Moves return an outcome object and the page decides how to show it.
// Defines the global OverlapState (and module.exports in node). Needs OverlapEngine.
//
//   const game = OverlapState.create(OverlapEngine, puzzle, savedProgressOrNull);
//   const outcome = game.guess(4, "LIGHT");   // { type: "hit", ... }
//
// Cells are numbered row by row from 0: in a 3×3 grid the middle cell is 4.

var OverlapState = (function () {
  "use strict";

  // 6 attempts (a puzzle can set its own: puzzle.attempts). Only a wrong word or a hint uses one; right answers are free.
  const ATTEMPTS = 6;

  // Progress is saved per date and per exact grid, so if a puzzle is ever corrected, players start it fresh.
  function storageKey(iso, puzzle) {
    const headers = puzzle.rows.concat(puzzle.cols).map((h) => (h.dir === "post" ? "_" : "") + h.word).join(",");
    return "overlap:" + (puzzle.mini ? "mini:" : "") + iso + ":" + headers;
  }

  function freshProgress(puzzle) {
    const cells = [];
    for (let i = 0; i < puzzle.rows.length * puzzle.cols.length; i++) {
      cells.push({ word: null,     // the word placed here
                   misses: [],     // wrong words tried here
                   attempts: 0,    // words tried here, right or wrong (2+ = not first try)
                   hint: null });  // { word, shown }: the hinted word and how many letters are revealed
    }
    return { cells, guessesUsed: 0, missCount: 0, over: false, hintsUsed: 0,
             seconds: 0,          // time spent playing, for the timer
             bonus: [],           // bonus words: real words that fit a square but aren't in the word bank
             livesBack: 0,        // Hard mode: each new bonus word gives back one used attempt
             history: [] };        // one "hit", "miss" or "hint" per guess spent, in order
  }

  // Bring progress saved by older versions of the game up to the current shape.
  function upgrade(progress) {
    // Saved before the history existed: show their misses first.
    if (!progress.history) {
      const hits = progress.guessesUsed - progress.missCount;
      progress.history = Array(progress.missCount).fill("miss").concat(Array(Math.max(0, hits)).fill("hit"));
    }
    if (progress.hintsUsed == null) progress.hintsUsed = 0;
    if (progress.seconds == null) progress.seconds = 0;
    if (!progress.bonus) progress.bonus = [];
    if (progress.livesBack == null) progress.livesBack = 0;
    return progress;
  }

  function create(Engine, puzzle, saved) {
    const rowCount = puzzle.rows.length, colCount = puzzle.cols.length;
    const attempts = puzzle.attempts || ATTEMPTS;
    const progress = saved ? upgrade(saved) : freshProgress(puzzle);
    let cachedAnalysis = null;

    // The word bank is the list of words that count, in Normal and in Hard. A word that fits both
    // headers but isn't in the bank is a bonus word: it doesn't fill the square and is free (see guess). Words already placed by
    // older versions of the game stay counted, so saved games still add up.
    const bank = Engine.wordBank(puzzle);
    const allowed = new Set(bank);
    progress.cells.forEach((cell) => { if (cell.word) allowed.add(cell.word); });

    // --- questions about a cell ---
    const rowOf = (i) => Math.floor(i / colCount);
    const colOf = (i) => i % colCount;
    const rowHeader = (i) => puzzle.rows[rowOf(i)];
    const colHeader = (i) => puzzle.cols[colOf(i)];
    const keyAnswer = (i) => puzzle.answers[rowOf(i)][colOf(i)];
    const keyIndexOf = (word) => puzzle.answers.flat().indexOf(word); // which cell the key uses this word for
    const cellName = (i) => rowHeader(i).word + " × " + colHeader(i).word;
    const compounds = (i, word) => [Engine.compound(rowHeader(i), word), Engine.compound(colHeader(i), word)];

    // --- questions about the game ---
    const cellCount = () => rowCount * colCount;
    const attemptsUsed = () => progress.missCount + (progress.hintsUsed || 0) - (progress.livesBack || 0);
    const attemptsLeft = () => attempts - attemptsUsed();
    const solvedCount = () => progress.cells.filter((cell) => cell.word).length;
    const isOver = () => progress.over;
    const isWon = () => solvedCount() === cellCount();

    // Did the player use a hint in this cell? Solved cells are green, or yellow if they did.
    const usedHint = (i) => !!progress.cells[i].hint;

    // One more second on the timer. Stops when the game is over.
    function tick() { if (!progress.over) progress.seconds++; }

    // The number of the cell holding this word, or -1.
    const whereUsed = (word) => progress.cells.findIndex((cell) => cell.word === word);

    // Every accepted word per cell (bank words only), the traps and the solution count. Slow, so worked out once per puzzle.
    function analysis() { return cachedAnalysis || (cachedAnalysis = Engine.analyse(puzzle, 20000, allowed)); }
    const isOnlyAnswer = (i) => analysis().cells[i].cands.length === 1;


    // Before a correct word goes into cell `at`, check every other open cell could still be
    // filled with its own different word. Returns null if it's fine, or { cell, only } naming
    // the cell that would be stranded (only: true when this word is that cell's only answer).
    // This is what keeps a puzzle from ever reaching a "no word left" dead end.
    // wouldStrand(-1, null) asks whether the board is already stuck.
    function wouldStrand(at, word) {
      const cells = analysis().cells;
      const open = cells.map((_, i) => i).filter((i) => i !== at && !progress.cells[i].word);

      const onlyHere = open.find((i) => cells[i].cands.length === 1 && cells[i].cands[0] === word);
      if (onlyHere !== undefined) return { cell: onlyHere, only: true };

      const taken = new Set(progress.cells.map((cell) => cell.word).filter(Boolean));
      if (word) taken.add(word);
      const options = new Map(open.map((i) => [i, cells[i].cands.filter((w) => !taken.has(w))]));

      // Match each open cell to a distinct word (augmenting paths); a cell that can't be matched is stranded.
      const holder = new Map(); // word -> cell using it
      let involved;              // cells in the last failed search: the group that's short of words
      const assign = (i, seen) => {
        involved.add(i);
        return options.get(i).some((w) => {
          if (seen.has(w)) return false;
          seen.add(w);
          if (!holder.has(w) || assign(holder.get(w), seen)) { holder.set(w, i); return true; }
          return false;
        });
      };
      const stuck = open.sort((a, b) => options.get(a).length - options.get(b).length)
        .find((i) => { involved = new Set(); return !assign(i, new Set()); });
      if (stuck === undefined) return null;
      // Name the cell in that group that wanted this word, since that's the one it visibly takes from.
      const wanted = [...involved].find((i) => cells[i].cands.includes(word));
      return { cell: wanted !== undefined ? wanted : stuck, only: false };
    }

    // --- moves ---

    // Record a bonus word. In Hard mode (opts.lifeBack) a new one gives back one used attempt.
    function addBonus(word, pair, opts) {
      const isNew = !progress.bonus.includes(word);
      let lifeBack = false;
      if (isNew) {
        progress.bonus.push(word);
        if (opts && opts.lifeBack && attemptsUsed() > 0) { progress.livesBack++; lifeBack = true; }
      }
      return { type: "bonus", word, compounds: pair, isNew, lifeBack };
    }

    // Would guessing `rawWord` in cell `at` be a miss (or an unjudgeable "unknown") only because our word list
    // is missing a compound? Returns the headers to look up in a dictionary, e.g.
    //   [{ side: "col", first: "SMOKE", second: "SHOP" }]
    // or null when the guess doesn't need a lookup (it's right, a bonus, used, retried, or empty).
    // If every listed compound turns out to be real, call dictionaryBonus() instead of guess().
    function missingCompounds(at, rawWord) {
      const word = Engine.norm(rawWord);
      if (!word || progress.over || whereUsed(word) >= 0 || progress.cells[at].misses.includes(word)) return null;
      const [withRow, withCol] = compounds(at, word);
      if (withRow && withCol) return null;
      const pairFor = (side, header) => ({ side, first: header.dir === "post" ? word : header.word, second: header.dir === "post" ? header.word : word });
      const out = [];
      if (!withRow) out.push(pairFor("row", rowHeader(at)));
      if (!withCol) out.push(pairFor("col", colHeader(at)));
      return out;
    }

    // The dictionary confirmed every compound missingCompounds() listed: a bonus word (free, never fills the square).
    // `found` maps "row"/"col" to the compound as the dictionary writes it ("smoke shop").
    function dictionaryBonus(at, rawWord, found, opts) {
      const word = Engine.norm(rawWord);
      const [withRow, withCol] = compounds(at, word);
      return Object.assign(addBonus(word, [withRow || found.row, withCol || found.col], opts), { fromDictionary: true });
    }

    // Try `rawWord` in cell `at`. Returns one of:
    //   { type: "empty" }                              nothing typed / game over
    //   { type: "used", word, cell, onlyAnswer }       already placed in `cell`: free
    //   { type: "retried", word }                      already missed in this cell: free
    //   { type: "stranded", word, only }               right, but another cell needs it: free
    //   { type: "unknown", word }                      not in our word list at all: can't judge it, free
    //   { type: "bonus", word, compounds, isNew, lifeBack }  fits, but isn't in the bank: a bonus word, free.
    //                                                  It doesn't fill the square or change the score. With
    //                                                  opts.lifeBack (Hard mode), a new one gives back a used attempt.
    // opts (optional): { lifeBack: true } in Hard mode; { checked: true } once the dictionary has confirmed the
    // missing compounds aren't real, so a word we've never seen is a miss instead of "unknown".
    //   { type: "hit", word, compounds, over } placed: free
    //   { type: "miss", word, rowWorks, colWorks, over } wrong: uses an attempt
    function guess(at, rawWord, opts) {
      const word = Engine.norm(rawWord);
      if (!word || progress.over) return { type: "empty" };
      const cell = progress.cells[at];

      const usedAt = whereUsed(word);
      if (usedAt >= 0) return { type: "used", word, cell: usedAt, onlyAnswer: isOnlyAnswer(usedAt) };
      if (cell.misses.includes(word)) return { type: "retried", word };

      // A real guess. It's right if the word makes a compound with both headers.
      const [withRow, withCol] = compounds(at, word);
      // Fits both headers but isn't one of today's answers for this square (not in the bank, or a rare compound
      // like moonwater): a free bonus word, not a hit.
      const todays = allowed.has(word) && (word === Engine.norm(keyAnswer(at)) ||
        (Engine.isCommon(puzzle.rows[rowOf(at)], word) && Engine.isCommon(puzzle.cols[colOf(at)], word)));
      if (withRow && withCol && !todays) return addBonus(word, [withRow, withCol], opts);
      const correct = !!(withRow && withCol);
      // A word we've never seen in any compound might still be real (our list has gaps), so don't charge for it,
      // unless the dictionary was checked and has neither compound (opts.checked): then it's a normal miss.
      if (!withRow && !withCol && !Engine.isKnownWord(word) && !(opts && opts.checked)) return { type: "unknown", word };

      // Right word, wrong place. (Skipped if the board was already stuck, e.g. old saved progress.)
      const strand = correct && !wouldStrand(-1, null) && wouldStrand(at, word);
      if (strand) return { type: "stranded", word, only: strand.only };

      cell.attempts++;
      let outcome;
      if (correct) {
        cell.word = word;
        if (isWon()) progress.over = true;
        outcome = { type: "hit", word, compounds: [withRow, withCol] };
      } else {
        cell.misses.push(word);
        progress.missCount++;
        progress.history.push("miss");
        outcome = { type: "miss", word, rowWorks: !!withRow, colWorks: !!withCol };
      }
      if (attemptsLeft() <= 0) progress.over = true;
      outcome.over = progress.over;
      return outcome;
    }

    // Take a placed word back out so it can go somewhere else. Free: no attempt is used.
    // Taking a word out only adds options, so it can never strand another cell. Returns the word or null.
    function takeOut(i) {
      const cell = progress.cells[i];
      if (progress.over || !cell.word) return null;
      const word = cell.word;
      cell.word = null;
      cell.attempts = cell.misses.length; // the removed word no longer counts as a try here
      return word;
    }

    // --- hints ---
    // A hint reveals one more letter of a word that fits the cell, for one attempt.
    // The hinted word is always one that can legally go there (not used, doesn't strand another cell),
    // preferring the intended answer. A hint can't spend your last attempt, and never shows the whole word.
    function hintWordFor(i) {
      const current = progress.cells[i].hint;
      const legal = (w) => whereUsed(w) < 0 && !wouldStrand(i, w);
      if (current && legal(current.word)) return current.word;
      const options = analysis().cells[i].cands.filter(legal);
      const key = keyAnswer(i);
      return options.includes(key) ? key
        : options.find((w) => Engine.isCommon(rowHeader(i), w) && Engine.isCommon(colHeader(i), w)) || options[0] || null;
    }
    function canHint(i) {
      const cell = progress.cells[i];
      if (progress.over || cell.word || attemptsLeft() <= 1) return false;
      const word = hintWordFor(i);
      return !!word && !(cell.hint && cell.hint.word === word && cell.hint.shown >= word.length - 1);
    }
    // Reveal one more letter in cell i. Returns the hint { word, shown } or null if not allowed.
    function useHint(i) {
      if (!canHint(i)) return null;
      const cell = progress.cells[i], word = hintWordFor(i);
      cell.hint = { word, shown: cell.hint && cell.hint.word === word ? cell.hint.shown + 1 : 1 };
      progress.hintsUsed = (progress.hintsUsed || 0) + 1;
      progress.history.push("hint");
      return cell.hint;
    }

    // --- navigation ---

    // The first unsolved cell at or after `from`, wrapping around; null if none.
    function firstOpen(from) {
      const n = progress.cells.length, start = from == null ? 0 : from;
      for (let k = 0; k < n; k++) {
        const i = (start + k) % n;
        if (!progress.cells[i].word) return i;
      }
      return null;
    }

    // The next unsolved cell from `i` stepping (rowStep, colStep), wrapping around; null if none.
    function step(i, rowStep, colStep) {
      const r = rowOf(i), c = colOf(i);
      for (let k = 1; k <= Math.max(rowCount, colCount); k++) {
        const next = ((r + rowStep * k + rowCount * 4) % rowCount) * colCount + (c + colStep * k + colCount * 4) % colCount;
        if (!progress.cells[next].word) return next;
      }
      return null;
    }

    // --- sharing ---

    // The text players paste to friends: 🟩 solved, 🟨 solved with a hint, ⬜ unsolved.
    // modeLabel ("Normal" / "Hard") is optional; when given it follows the date.
    function shareText(dayLabel, modeLabel) {
      const misses = plural(progress.missCount, "miss", "misses");
      const hints = progress.hintsUsed ? ` · ${plural(progress.hintsUsed, "hint")}` : "";
      const bonus = progress.bonus.length ? ` · ✨${progress.bonus.length}` : "";
      const lines = [`Ooverlapp${puzzle.mini ? " Mini" : ""} · ${dayLabel}${modeLabel ? " · " + modeLabel : ""} — ${solvedCount()}/${cellCount()}, ${misses}${hints}${bonus}`];
      for (let r = 0; r < rowCount; r++) {
        lines.push(progress.cells.slice(r * colCount, (r + 1) * colCount)
          .map((cell) => !cell.word ? "⬜" : cell.hint ? "🟨" : "🟩").join(""));
      }
      return lines.join("\n");
    }

    // What gets written to the stats when the game ends.
    function result() {
      return { won: isWon(), misses: progress.missCount, found: solvedCount(), total: cellCount() };
    }

    return {
      ATTEMPTS: attempts, puzzle, progress, rowCount, colCount, bank,
      // cells
      rowHeader, colHeader, keyAnswer, keyIndexOf, cellName, compounds, cell: (i) => progress.cells[i],
      whereUsed, isOnlyAnswer, analysis, wouldStrand,
      // game
      cellCount, attemptsUsed, attemptsLeft, solvedCount, isOver, isWon, usedHint, tick, result,
      // moves
      guess, missingCompounds, dictionaryBonus, takeOut, hintWordFor, canHint, useHint, firstOpen, step,
      shareText
    };
  }

  // plural(1, "point") -> "1 point", plural(3, "point") -> "3 points", plural(2, "miss", "misses") -> "2 misses"
  function plural(count, one, many) { return count + " " + (count === 1 ? one : many || one + "s"); }

  // A hint as shown on the board: "S U _ _ _"
  function hintPattern(hint) { return hint.word.split("").map((ch, k) => (k < hint.shown ? ch : "_")).join(" "); }

  // The timer: 134 -> "2:14", 3725 -> "1:02:05"
  function formatTime(total) {
    const two = (n) => String(n).padStart(2, "0");
    const h = Math.floor(total / 3600), m = Math.floor(total % 3600 / 60), s = total % 60;
    return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
  }

  return { ATTEMPTS, create, freshProgress, upgrade, storageKey, plural, hintPattern, formatTime };
})();

if (typeof module !== "undefined") module.exports = OverlapState;
