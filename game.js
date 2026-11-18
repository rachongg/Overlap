// Overlap — the game page.
//
// This file turns taps and typing into moves and draws the page. The rules of the word
// game (which compounds exist, how a day's grid is generated, how rare an answer is) are
// in engine.js. The page's elements are in index.html and their looks in styles.css.
//
// Contents
//    1. Setup              engine, puzzle list, small helpers, browser storage
//    2. Which day          today's date, the date on screen, finding its puzzle
//    3. Game state         the puzzle on screen and the player's progress in it
//    4. Rarity             colors for less expected answers
//    5. Moves              select a cell, guess, arrow keys
//    6. Drawing the page   title, attempt hearts, grid, entry box
//    7. Results            end-of-game panel, share text, countdown
//    8. Stats and streaks
//    9. Dialogs and theme  how to play, rarity guide, light / dark
//   10. Admin mode         browse dates, show answers
//   11. Wiring             connect buttons and keys to the functions above
//   12. Start
(function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // 1. Setup
  // ---------------------------------------------------------------------------

  const Engine = OverlapEngine;
  Engine.build(OVERLAP_WORDS);

  // Hand-written puzzles first, then locked generated days (tools/lock.js). Any other date is generated live.
  const DATED_PUZZLES = OVERLAP_PUZZLES.concat(typeof OVERLAP_LOCKED !== "undefined" ? OVERLAP_LOCKED : []);

  const $ = (id) => document.getElementById(id);

  // plural(1, "point") -> "1 point", plural(3, "point") -> "3 points", plural(2, "miss", "misses") -> "2 misses"
  const plural = (count, one, many) => count + " " + (count === 1 ? one : many || one + "s");

  // Everything saved lives in this browser only. A private window or blocked storage just starts fresh.
  const STORE = { theme: "overlap:theme", stats: "overlap:stats", admin: "overlap:admin", seenHelp: "overlap:seenHelp" };
  function load(key, fallback) {
    try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; } catch (e) { return fallback; }
  }
  function save(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }
  function forget(key) { try { localStorage.removeItem(key); } catch (e) {} }

  // ---------------------------------------------------------------------------
  // 2. Which day
  // ---------------------------------------------------------------------------
  // One puzzle per day, changing at local midnight. Dates are written "2026-11-21".

  function toIso(date) {
    return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
  }
  function fromIso(iso) { return new Date(iso + "T00:00:00"); }

  const now = new Date();
  const realToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const realTodayIso = toIso(realToday);

  // The date on screen. Usually today, but ?date= and admin mode can show another day.
  let shownDate, shownIso;
  function isPreview() { return shownIso !== realTodayIso; }

  // For testing, ?date=2026-11-20 previews another day.
  function dateFromUrl() {
    try {
      const q = new URLSearchParams(location.search).get("date");
      return q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : null;
    } catch (e) { return null; }
  }

  // A puzzle dated that day wins. Otherwise the generator builds one from the date,
  // so every player gets the same grid. The weekday sets the difficulty.
  function puzzleFor(iso) {
    return DATED_PUZZLES.find((p) => p.date === iso) || Engine.generate(iso) || DATED_PUZZLES[0];
  }

  function openDate(iso) {
    shownDate = fromIso(iso);
    shownIso = toIso(shownDate);
    openPuzzle(puzzleFor(shownIso));
  }

  // ---------------------------------------------------------------------------
  // 3. Game state
  // ---------------------------------------------------------------------------
  // Cells are numbered row by row from 0: in a 3×3 grid the middle cell is 4.

  let puzzle;               // { title, note, rows: [header], cols: [header], answers: [[word]] }
  let rowCount, colCount;
  let progress;             // what the player has done so far, see freshProgress()
  let selected = null;      // number of the selected cell, or null
  let cachedAnalysis = null;
  const admin = { on: false, showAnswers: false, peekCell: null };

  function freshProgress(p) {
    const cells = [];
    for (let i = 0; i < p.rows.length * p.cols.length; i++) {
      cells.push({ word: null,     // the word placed here
                   misses: [],     // wrong words tried here
                   attempts: 0,    // words tried here, right or wrong (2+ = not first try)
                   hint: null });  // { word, shown }: the hinted word and how many letters are revealed
    }
    return { cells, guessesUsed: 0, missCount: 0, over: false, hintsUsed: 0,
             history: [] };        // one "hit", "miss" or "hint" per guess spent, in order (colors the pips)
  }

  // Progress is saved per date and per exact grid, so if a puzzle is ever corrected, players start it fresh.
  function progressKey() {
    const headers = puzzle.rows.concat(puzzle.cols).map((h) => (h.dir === "post" ? "_" : "") + h.word).join(",");
    return "overlap:" + shownIso + ":" + headers;
  }
  function saveProgress() { save(progressKey(), progress); }

  function openPuzzle(p) {
    puzzle = p; rowCount = p.rows.length; colCount = p.cols.length;
    progress = load(progressKey(), null) || freshProgress(p);
    // Games saved before the pips were colored in order have no history: show their misses first.
    if (!progress.history) {
      const hits = progress.guessesUsed - progress.missCount;
      progress.history = Array(progress.missCount).fill("miss").concat(Array(hits).fill("hit"));
    }
    cachedAnalysis = null; selected = null;
    if (admin.peekCell != null) { admin.peekCell = null; $("peek").hidden = true; }
    renderAll();
    if (!progress.over) selectFirstOpen();
  }

  // --- questions about a cell ---
  const rowHeader = (i) => puzzle.rows[Math.floor(i / colCount)];
  const colHeader = (i) => puzzle.cols[i % colCount];
  const keyAnswer = (i) => puzzle.answers[Math.floor(i / colCount)][i % colCount];
  const keyIndexOf = (word) => puzzle.answers.flat().indexOf(word); // which cell the key uses this word for
  const cellName = (i) => rowHeader(i).word + " × " + colHeader(i).word;
  const cellElement = (i) => $("grid").querySelector('.cell[data-i="' + i + '"]');

  // --- questions about the game ---
  const cellCount = () => rowCount * colCount;
  // 6 attempts. Only a wrong word or a hint uses one; right answers are free.
  // Worked out from the miss and hint counts, so games saved under the old rules carry over.
  const ATTEMPTS = 6;
  const totalGuesses = () => ATTEMPTS;
  const attemptsUsed = () => progress.missCount + (progress.hintsUsed || 0);
  const guessesLeft = () => ATTEMPTS - attemptsUsed();
  const solvedCount = () => progress.cells.filter((cell) => cell.word).length;
  const missesText = () => plural(progress.missCount, "miss", "misses");

  // The number of the cell holding this word, or -1.
  function whereUsed(word) { return progress.cells.findIndex((cell) => cell.word === word); }

  function isOnlyAnswer(i) { return analysis().cells[i].cands.length === 1; }

  // Every accepted word per cell, the traps and the solution count. Slow, so worked out once per puzzle.
  function analysis() { return cachedAnalysis || (cachedAnalysis = Engine.analyse(puzzle, 20000)); }

  // Before a correct word goes into cell `at`, check every other open cell could still be
  // filled with its own different word. Returns null if it's fine, or { cell, only } naming
  // the cell that would be stranded (only: true when this word is that cell's only answer).
  // This is what keeps a puzzle from ever reaching a "no word left" dead end.
  function wouldStrand(at, word) {
    const cells = analysis().cells;
    const open = cells.map((_, i) => i).filter((i) => i !== at && !progress.cells[i].word);

    const onlyHere = open.find((i) => cells[i].cands.length === 1 && cells[i].cands[0] === word);
    if (onlyHere !== undefined) return { cell: onlyHere, only: true };

    const taken = new Set(progress.cells.map((cell) => cell.word).filter(Boolean)).add(word);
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

  // --- hints ---
  // A hint reveals one more letter of a word that fits the selected cell, for one guess.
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
  function hintPattern(hint) { return hint.word.split("").map((ch, k) => (k < hint.shown ? ch : "_")).join(" "); }
  function canHint(i) {
    const cell = progress.cells[i];
    if (progress.over || cell.word || guessesLeft() <= 1) return false;
    const word = hintWordFor(i);
    return !!word && !(cell.hint && cell.hint.word === word && cell.hint.shown >= word.length - 1);
  }
  function useHint() {
    if (selected === null || !canHint(selected)) return;
    const cell = progress.cells[selected], word = hintWordFor(selected);
    cell.hint = { word, shown: cell.hint && cell.hint.word === word ? cell.hint.shown + 1 : 1 };
    progress.hintsUsed = (progress.hintsUsed || 0) + 1;
    progress.history.push("hint");
    saveProgress();
    renderStatus(); renderGrid(); renderEntry();
    setMessage(`Hint: ${hintPattern(cell.hint)} (${word.length} letters). That used an attempt.`, "info");
    $("input").focus({ preventScroll: true });
  }

  // --- dictionary definitions (Wiktionary), to show answers are real words ---
  // Fetched only when the player asks, cached for the session. Text is inserted as plain text.
  const definitionCache = new Map();
  function plainText(html) { return new DOMParser().parseFromString(html || "", "text/html").body.textContent.trim(); }
  function lookUp(term) {
    if (definitionCache.has(term)) return definitionCache.get(term);
    const request = (async () => {
      const url = "https://en.wiktionary.org/api/rest_v1/page/definition/" + encodeURIComponent(term.replace(/ /g, "_"));
      const res = await fetch(url);
      if (res.status === 404) return null;                 // genuinely no entry
      if (!res.ok) throw new Error("dictionary " + res.status); // busy or offline: say so, retry later
      const data = await res.json();
      const senses = [];
      (data.en || []).forEach((entry) => (entry.definitions || []).forEach((d) => {
        const text = plainText(d.definition);
        if (text) senses.push({ pos: entry.partOfSpeech || "", text });
      }));
      if (!senses.length) return null;
      // "Alternative spelling of snow line." -> show snow line's entry instead.
      const alt = senses[0].text.match(/^Alternative (?:spelling|form|letter-case form) of (.+?)\.?$/i);
      if (alt && alt[1].toLowerCase() !== term) {
        const target = await lookUp(alt[1].toLowerCase());
        if (target) return Object.assign({}, target, { via: alt[1] });
      }
      return { senses: senses.slice(0, 2) };
    })().catch(() => {
      definitionCache.delete(term); // don't remember failures, so the next tap tries again
      return { error: true };
    });
    definitionCache.set(term, request);
    return request;
  }
  function wiktionaryLink(term) { return "https://en.wiktionary.org/wiki/" + encodeURIComponent(term.replace(/ /g, "_")); }

  // Opens the dictionary popup for a word placed in cell i (both of its compounds).
  function showDefinitions(i, word) {
    const terms = [Engine.compound(rowHeader(i), word), Engine.compound(colHeader(i), word)].filter(Boolean);
    const body = $("defBody");
    body.textContent = "";
    $("defTitle").textContent = word;
    terms.forEach((term) => {
      const block = document.createElement("div");
      block.className = "def";
      const head = document.createElement("h3");
      head.textContent = term;
      const text = document.createElement("div");
      text.className = "def-text";
      text.textContent = "Looking it up…";
      const link = document.createElement("a");
      link.href = wiktionaryLink(term); link.target = "_blank"; link.rel = "noopener";
      link.textContent = "Wiktionary ↗";
      block.append(head, text, link);
      body.append(block);
      lookUp(term).then((entry) => {
        text.textContent = "";
        if (!entry) { text.textContent = "No dictionary entry found."; return; }
        if (entry.error) { text.textContent = "Couldn't reach the dictionary just now. Close this and try again in a moment."; return; }
        if (entry.via) {
          const via = document.createElement("div");
          via.className = "def-via";
          via.textContent = `Also written “${entry.via}”`;
          text.append(via);
        }
        entry.senses.forEach((sense) => {
          const line = document.createElement("p");
          if (sense.pos) { const pos = document.createElement("i"); pos.textContent = sense.pos.toLowerCase() + " "; line.append(pos); }
          line.append(sense.text);
          text.append(line);
        });
      });
    });
    $("defDialog").showModal();
  }

  // ---------------------------------------------------------------------------
  // 4. Rarity
  // ---------------------------------------------------------------------------


  // Shown in the rarity guide: [answer, compound with one header, compound with the other]
  const RARITY_EXAMPLES = {
    common: ["LIGHT", "firelight", "sunlight"], uncommon: ["SIDE", "fireside", "backside"],
    rare: ["PRINT", "footprint", "handprint"], ultra: ["FALL", "snowfall", "starfall"]
  };

  function rarityLabel(id) { return Engine.rarityTiers.find((tier) => tier.id === id).label; }
  function rarityBadge(id) { return `<span class="badge rar rar-${id}">${rarityLabel(id)}</span>`; }

  // Rarity of the word placed in a cell.
  function rarityOf(i) { return Engine.rarity(rowHeader(i), colHeader(i), progress.cells[i].word, keyAnswer(i)); }

  function rarityCounts() {
    const counts = { common: 0, uncommon: 0, rare: 0, ultra: 0 };
    progress.cells.forEach((cell, i) => { if (cell.word) counts[rarityOf(i)]++; });
    return counts;
  }

  // ---------------------------------------------------------------------------
  // 5. Moves
  // ---------------------------------------------------------------------------

  function select(i) {
    if (progress.over) return;
    selected = i;
    setMessage("", "");
    $("input").value = "";
    renderGrid(); renderEntry();
    if (!progress.cells[i].word) $("input").focus({ preventScroll: true });
  }

  // Select the first unsolved cell at or after `from`, wrapping around.
  function selectFirstOpen(from) {
    const start = from == null ? 0 : from;
    for (let k = 0; k < progress.cells.length; k++) {
      const i = (start + k) % progress.cells.length;
      if (!progress.cells[i].word) { selected = i; renderGrid(); renderEntry(); return; }
    }
    selected = null; renderEntry();
  }

  // Arrow keys: step to the next unsolved cell in that direction, wrapping around.
  function move(rowStep, colStep) {
    if (selected === null) return selectFirstOpen();
    const r = Math.floor(selected / colCount), c = selected % colCount;
    for (let step = 1; step <= Math.max(rowCount, colCount); step++) {
      const nextRow = (r + rowStep * step + rowCount * 4) % rowCount;
      const nextCol = (c + colStep * step + colCount * 4) % colCount;
      const i = nextRow * colCount + nextCol;
      if (!progress.cells[i].word) { select(i); return; }
    }
  }

  function guess() {
    if (selected === null || progress.over) return;
    const word = Engine.norm($("input").value);
    if (!word) return;
    const at = selected, cell = progress.cells[at];

    // Repeats are free: explain, don't use an attempt.
    const usedAt = whereUsed(word);
    if (usedAt >= 0) {
      // Answers can't be repeated. Say so, and note when it's that cell's only answer.
      setMessage(isOnlyAnswer(usedAt)
        ? `${word} is already used in ${cellName(usedAt)}, where it's the only answer. Answers can't be repeated.`
        : `${word} is already used in ${cellName(usedAt)}. Answers can't be repeated.`, "info");
      animate(usedAt, "pop");
      return;
    }
    // Already guessed this word in this cell: pop up a note, don't use an attempt.
    if (cell.misses.includes(word)) {
      toast("You already guessed this word", true);
      setMessage(`You already guessed ${word} here.`, "info");
      animate(at, "shake");
      $("input").value = ""; renderEntry();
      return;
    }

    // A real guess. It's right if the word makes a compound with both headers.
    const withRow = Engine.compound(rowHeader(at), word), withCol = Engine.compound(colHeader(at), word);
    const correct = withRow && withCol;

    // Right word, wrong place: it's needed elsewhere. Explain, don't place it, don't use an attempt.
    // (Skipped if the puzzle was already stuck, e.g. progress saved before this check existed.)
    const strand = correct && !wouldStrand(-1, null) && wouldStrand(at, word);
    if (strand) {
      setMessage(strand.only
        // Don't say which cell needs it: that would give away an answer.
        ? `${word} works here, but it can't be used here. Another cell needs it.`
        : `${word} works here, but it can't be used here. It would leave another cell without an answer.`, "info");
      $("input").value = ""; renderEntry();
      return;
    }
    cell.attempts++;
    if (!correct) progress.history.push("miss"); // right answers don't use an attempt
    if (correct) {
      cell.word = word;
      setMessage(`✓ ${withRow} + ${withCol} · ${rarityLabel(rarityOf(at))}`, "good");
      if (solvedCount() === cellCount()) progress.over = true;
    } else {
      cell.misses.push(word); progress.missCount++;
      const row = rowHeader(at).word, col = colHeader(at).word;
      const why = withRow ? `${row} works, ${col} doesn't`
        : withCol ? `${col} works, ${row} doesn't`
        : "Neither header makes a word with it";
      setMessage(`✗ ${word}: ${why}.`, "bad");
    }
    if (guessesLeft() <= 0) progress.over = true;
    saveProgress();
    $("input").value = "";

    if (progress.over) { showGameOver(); return; }

    renderStatus();
    if (correct) {
      selectFirstOpen(at + 1);
      animate(at, "pop");
      $("input").focus({ preventScroll: true });
    } else {
      renderGrid(); renderEntry();
      animate(at, "shake");
    }
  }


  // Take a placed word back out so it can go somewhere else. Free: no guess is used.
  // Taking a word out only adds options, so it can never strand another cell.
  function takeOutSelected() {
    if (selected === null || progress.over) return;
    const at = selected, cell = progress.cells[at], word = cell.word;
    if (!word) return;
    cell.word = null;
    cell.attempts = cell.misses.length; // the removed word no longer counts as a try here
    saveProgress();
    select(at); // redraws the grid and the typing box for this now-empty cell
    setMessage(`${word} taken out. You can use it somewhere else.`, "info");
  }

  function showGameOver() {
    selected = null;
    renderAll();
    $("results").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function resetPuzzle() {
    forget(progressKey());
    openPuzzle(puzzle);
    toast("Puzzle reset");
  }

  // ---------------------------------------------------------------------------
  // 6. Drawing the page
  // ---------------------------------------------------------------------------
  // Each render function rebuilds one part of the page from the state above.

  // --- daily titles ---
  // Hand-written puzzles keep their own title. Every other day gets a word-play title picked by date,
  // skipping any title that uses one of that day's headers or answers (so it can't give anything away).
  const DAILY_TITLES = [
    "Common Ground", "Double Take", "Fair Share", "Crossroads", "Middle Ground", "Two-Way Street",
    "Mix and Match", "Halfway House", "Meeting Point", "Common Thread", "Pair Up", "Odd Couple",
    "Shared Space", "Back to Back", "Side by Side", "Hand in Hand", "Two of a Kind", "Doubleheader",
    "Tag Team", "Word Play", "Mash-Up", "Missing Link", "Joint Venture", "In Between", "Bridge the Gap",
    "Close Quarters", "Crossover", "Second Nature", "Patchwork", "Building Blocks", "Puzzle Pieces",
    "Common Cause", "Mutual Friends", "Plus One", "Best of Both", "Both Ways", "Team Effort",
    "Perfect Match", "Better Half", "Common Denominator", "Join the Dots", "Word Ladder", "Linked Up",
    "Tie the Knot", "Double Duty", "Meet in the Middle", "Kindred Spirits", "Partners in Rhyme",
    "Crisscross", "Fill the Gap", "Brain Teaser", "Two by Two", "Common Knowledge", "All Together"
  ];
  function titleFor(p, iso) {
    if (!p.generated && p.title) return p.title;
    const used = new Set(p.rows.concat(p.cols).map((h) => h.word).concat(p.answers.flat()));
    const fits = (t) => !t.toUpperCase().split(/[^A-Z]+/).some((w) => used.has(w));
    // Step through the list 7 at a time (7 and the list length share no factor), so every title
    // comes up once before any repeats. Skip forward past titles that would give something away.
    const n = DAILY_TITLES.length, day = Math.round(fromIso(iso) / 864e5);
    for (let k = 0; k < n; k++) {
      const title = DAILY_TITLES[((day + k) * 7) % n];
      if (fits(title)) return title;
    }
    return DAILY_TITLES[(day * 7) % n];
  }

  function renderAll() {
    $("title").textContent = titleFor(puzzle, shownIso);
    $("note").textContent = ""; // titles only, no explanation underneath
    $("helpGuesses").textContent = totalGuesses();
    $("date").textContent = shownDate.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) +
      (isPreview() ? " · preview" : "");
    renderStatus(); renderGrid(); renderEntry();
    if (progress.over) recordResult();
    renderResults();
  }

  // The attempts indicator: 6 hearts. Filled hearts are attempts left; each wrong word or hint
  // empties one, from the right. (Right answers are free.) The heart that was just lost shrinks away.
  const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.3l-1.3-1.2C6 14.9 3 12.2 3 8.8 3 6.1 5.1 4 7.8 4c1.5 0 3 .7 4.2 1.9C13.2 4.7 14.7 4 16.2 4 18.9 4 21 6.1 21 8.8c0 3.4-3 6.1-7.7 10.3L12 20.3z"/></svg>';
  let heartsShown = null;
  function renderStatus() {
    const left = guessesLeft();
    let html = "";
    for (let i = 0; i < ATTEMPTS; i++) {
      const justLost = heartsShown !== null && i < heartsShown && i >= left;
      html += `<span class="heart ${i < left ? "full" : "lost"}${justLost ? " just-lost" : ""}">${HEART}</span>`;
    }
    heartsShown = left;
    $("pips").innerHTML = html;
    $("guessText").textContent = `${left} of ${ATTEMPTS} attempts left`;
  }


  // --- the grid ---

  // The dot shows which side the player's word goes on: SUN· or ·BALL
  function headerHTML(header) {
    const dot = '<span class="slot">·</span>';
    return header.dir === "post" ? dot + header.word : header.word + dot;
  }
  function headerCellHTML(header, side) { // side: "row" or "col"
    const long = header.word.length >= 6 ? " long" : "";
    const role = side === "row" ? "rowheader" : "columnheader";
    return `<div class="hdr ${side}${long}" role="${role}">${headerHTML(header)}</div>`;
  }

  function renderGrid() {
    const grid = $("grid");
    grid.className = "grid n" + rowCount;
    grid.style.gridTemplateColumns = `minmax(64px, 0.9fr) repeat(${colCount}, 1fr)`;
    let html = `<div class="corner">${solvedCount()}/${cellCount()}<br>solved</div>`;
    html += puzzle.cols.map((header) => headerCellHTML(header, "col")).join("");
    puzzle.rows.forEach((header, r) => {
      html += headerCellHTML(header, "row");
      for (let c = 0; c < colCount; c++) {
        const i = r * colCount + c;
        html += cellHTML(i);
      }
    });
    grid.innerHTML = html;
  }

  function cellHTML(i) {
    const cell = progress.cells[i];
    const classes = ["cell"];
    const missMarks = (cell.hint && !cell.word ? `<div class="hintpat">${hintPattern(cell.hint)}</div>` : "") +
      (cell.misses.length ? `<div class="tries">${"×".repeat(cell.misses.length)}</div>` : "");
    let inner;

    if (cell.word) {
      classes.push("solved", "rar-" + rarityOf(i));
      inner = `<div class="w">${cell.word}</div>` +
        `<div class="c">${Engine.compound(rowHeader(i), cell.word)}<br>${Engine.compound(colHeader(i), cell.word)}</div>`;
    } else if (admin.showAnswers) {
      inner = adminAnswerHTML(i) + missMarks;
    } else if (progress.over) {
      classes.push("revealed");
      // Show the answer with both compounds, so the player sees why it works.
      const answer = keyAnswer(i);
      inner = `<div class="w">${answer}</div>` +
        `<div class="c">${Engine.compound(rowHeader(i), answer)}<br>${Engine.compound(colHeader(i), answer)}</div>`;
    } else {
      inner = missMarks;
    }

    if (selected === i) classes.push("sel");

    // A selected solved cell gets a small trash icon in its corner to take the word out.
    if (cell.word && selected === i && !progress.over) {
      inner += `<span class="cell-trash" data-takeout="${i}" role="button" aria-label="Take out ${cell.word}" title="Take out ${cell.word}">` +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M4 7h16M10 11v6M14 11v6M5.5 7l1 12.5a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5L18.5 7M9 7V4.5h6V7"/></svg></span>';
    }

    const label = cellName(i) + (cell.word ? `, solved: ${cell.word} (${rarityLabel(rarityOf(i))})` : ", empty");
    return `<button class="${classes.join(" ")}" data-i="${i}" role="gridcell" aria-label="${label}"` +
      `${progress.over ? " disabled" : ""}>${inner}</button>`;
  }

  // --- the entry box under the grid ---

  // "SUN" + word, or word + "BALL", with a blank until something is typed.
  function previewHTML(header, word) {
    const typed = `<b class="${word ? "" : "blank"}">${word || "____"}</b>`;
    return header.dir === "post" ? `<span>${typed}${header.word}</span>` : `<span>${header.word}${typed}</span>`;
  }

  function renderEntry() {
    const input = $("input"), button = $("go");
    if (progress.over) { $("entry").hidden = true; return; }
    $("entry").hidden = false; $("form").hidden = false;

    $("hintBtn").hidden = true;
    if (selected === null) {
      $("preview").innerHTML = '<div class="hint">Tap a cell to start.</div>';
      input.disabled = true; button.disabled = true; input.placeholder = "Pick a cell";
      return;
    }

    // A solved cell: just show its word. The trash icon on the cell takes it out.
    // (Definitions wait for the answer review at the end.)
    const placed = progress.cells[selected].word;
    $("form").hidden = !!placed;
    if (placed) {
      $("preview").innerHTML = `<div class="hint">${placed} is placed here.</div>`;
      return;
    }

    const word = Engine.norm(input.value);
    $("preview").innerHTML = previewHTML(rowHeader(selected), word) + previewHTML(colHeader(selected), word);
    input.disabled = false; button.disabled = !word; input.placeholder = "Type a word";
    $("hintBtn").hidden = false;
    $("hintBtn").disabled = !canHint(selected);
    $("hintBtn").title = guessesLeft() <= 1 ? "Hints can't use your last attempt" : "Reveal a letter · uses 1 attempt";
  }

  // --- small feedback ---

  // The line under the entry box. kind: "good", "bad", "info" or "".
  function setMessage(text, kind) { const el = $("msg"); el.textContent = text; el.className = "msg " + (kind || ""); }

  let toastTimer = null;
  // toast(text) shows at the top of the screen; toast(text, true) shows over the middle of the board.
  function toast(text, onBoard) {
    const el = $("toast");
    el.classList.toggle("on-board", !!onBoard);
    if (onBoard) {
      const r = $("grid").getBoundingClientRect();
      el.style.left = r.left + r.width / 2 + "px";
      el.style.top = r.top + r.height / 2 + "px";
    } else {
      el.style.left = ""; el.style.top = "";
    }
    el.textContent = text; el.classList.add("show");
    clearTimeout(toastTimer); // a new toast restarts the timer instead of being cut short
    toastTimer = setTimeout(() => el.classList.remove("show"), 1800);
  }

  // Play a cell animation: "pop" (placed / already used here) or "shake" (miss).
  function animate(i, name) {
    const el = cellElement(i);
    if (!el) return;
    el.classList.remove("shake");
    void el.offsetWidth; // restarts the animation if it is already running
    el.classList.add(name);
  }

  // ---------------------------------------------------------------------------
  // 7. Results
  // ---------------------------------------------------------------------------

  function renderResults() {
    const box = $("results");
    box.hidden = !progress.over;
    if (!progress.over) return;

    const solved = solvedCount(), total = cellCount();
    const headline = solved < total ? "Out of attempts."
      : progress.missCount === 0 ? "Flawless."
      : progress.missCount <= 1 ? "Nicely done."
      : "Got there.";

    box.innerHTML =
      `<h2>${headline}</h2>` +
      `<div class="sub">${solved} of ${total} solved · ${missesText()}</div>` +
      `<div class="share" id="shareText">${shareText()}</div>` +
      '<div class="row-btns"><button class="primary" id="copyBtn">Copy result</button></div>' +
      '<div class="countdown" id="countdown"></div>' +
      (isPreview() ? "" : `<div class="stats-block"><h3>Your stats</h3>${statsHTML()}</div>`) +
      `<div class="review"><h3>Answer review</h3>${analysis().cells.map(reviewRowHTML).join("")}</div>`;

    $("copyBtn").onclick = copyShareText;
    box.onclick = (e) => {
      const btn = e.target.closest("[data-def]");
      if (btn) showDefinitions(+btn.dataset.def, btn.dataset.word);
    };
    startCountdown();
  }

  // One line of the answer review: what the player wrote, the key, and what else would have worked.
  function reviewRowHTML(cell, i) {
    const mine = progress.cells[i].word, intended = keyAnswer(i);
    const trapWords = [...new Set(analysis().traps.filter((t) => t.r === cell.r && t.c === cell.c).map((t) => t.word))];
    const others = cell.cands.filter((word) => word !== mine && word !== intended && !trapWords.includes(word));

    const badges = (mine ? rarityBadge(rarityOf(i)) : '<span class="badge miss">unsolved</span>') +
      (cell.cands.length === 1 ? '<span class="badge only">only answer</span>' : "") +
      (trapWords.length ? '<span class="badge trap" title="Trap: a word that fits here is needed in another cell">trap</span>' : "");
    // Unsolved cells show the key answer itself; solved-with-another-word cells note the key.
    const keyNote = mine && mine !== intended ? ` <span class="key-note">(key: ${intended})</span>` : "";

    // A word chip; tapping it shows that word's two compounds in the dictionary.
    const SEP = '<span class="sep">,</span>'; // words are listed with commas: CAKE, POT
    const chip = (word, note) => `<button class="chip" data-def="${i}" data-word="${word}" title="Definitions">` +
      `${word}${note ? `<small>(${note})</small>` : ""}</button>`;

    let lists = "";
    if (others.length) {
      lists += `<div class="chips"><span class="chips-label">Also works here:</span>${others.map((w) => chip(w)).join(SEP)}</div>`;
    }
    // Words that fit here too, but the key needs them in another cell (answers can't repeat).
    const elsewhere = trapWords.map((word) => {
      const j = keyIndexOf(word);
      return j < 0 ? "" : chip(word, (isOnlyAnswer(j) ? "only answer for " : "for ") + cellName(j));
    }).filter(Boolean).join(SEP);
    if (elsewhere) lists += `<div class="chips"><span class="chips-label">Needed elsewhere:</span>${elsewhere}</div>`;

    const defWord = mine || intended;
    const define = `<button class="defbtn" data-def="${i}" data-word="${defWord}">📖 Define</button>`;
    return `<div class="rv"><div class="rv-head"><div><span class="k">${cellName(i)}</span>` +
      `<span class="ans">${mine || intended}</span>${keyNote}${badges}</div>${define}</div>` +
      lists + "</div>";
  }


  // The text players paste to friends: 🟩 first try, 🟨 took more than one try, ⬜ unsolved.
  function shareText() {
    const day = shownDate.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const hints = progress.hintsUsed ? ` · ${plural(progress.hintsUsed, "hint")}` : "";
    const lines = [`Overlap · ${day} — ${solvedCount()}/${cellCount()}, ${missesText()}${hints}`];
    for (let r = 0; r < rowCount; r++) {
      lines.push(progress.cells.slice(r * colCount, (r + 1) * colCount)
        .map((cell) => !cell.word ? "⬜" : cell.attempts > 1 ? "🟨" : "🟩").join(""));
    }
    const counts = rarityCounts();
    const finds = [["uncommon", "🔵"], ["rare", "🟣"], ["ultra", "✨"]]
      .filter(([id]) => counts[id])
      .map(([id, emoji]) => `${emoji} ${counts[id]} ${rarityLabel(id).toLowerCase()}`);
    if (finds.length) lines.push(finds.join(" · "));
    return lines.join("\n");
  }

  function copyShareText() {
    const text = shareText();
    const copied = () => toast("Copied");
    // Older browsers and pages opened as a file have no clipboard API: copy from a hidden text box instead.
    const fallback = () => {
      const box = document.createElement("textarea");
      box.value = text; document.body.appendChild(box); box.select();
      try { document.execCommand("copy"); copied(); } catch (e) { toast("Couldn't copy"); }
      box.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(copied, fallback);
    else fallback();
  }

  // Time until the next puzzle (local midnight), ticking in the results panel.
  let countdownTimer = null;
  function startCountdown() {
    const two = (number) => String(number).padStart(2, "0");
    const tick = () => {
      const el = $("countdown");
      if (!el) return clearInterval(countdownTimer);
      const midnight = new Date(realToday.getFullYear(), realToday.getMonth(), realToday.getDate() + 1);
      const msLeft = midnight - new Date(), seconds = Math.floor(msLeft / 1000);
      if (msLeft <= 0) {
        el.innerHTML = 'A new puzzle is ready. <button class="ghost" onclick="location.reload()">Play</button>';
        return clearInterval(countdownTimer);
      }
      el.innerHTML = `Next puzzle in<b>${Math.floor(seconds / 3600)}:${two(Math.floor(seconds % 3600 / 60))}:${two(seconds % 60)}</b>`;
    };
    clearInterval(countdownTimer);
    tick();
    countdownTimer = setInterval(tick, 1000);
  }

  // ---------------------------------------------------------------------------
  // 8. Stats and streaks
  // ---------------------------------------------------------------------------
  // Only the real day's puzzle counts (not previews of other dates).
  // Saved as { days: { "2026-11-21": { won, misses } } }.

  let statsInMemory = null; // keeps stats for this visit if the browser won't store them
  function loadStats() { return load(STORE.stats, null) || statsInMemory || { days: {} }; }
  function saveStats(stats) { statsInMemory = stats; save(STORE.stats, stats); }

  function recordResult() {
    if (isPreview()) return;
    const stats = loadStats();
    if (stats.days[shownIso]) return; // already recorded
    stats.days[shownIso] = { won: solvedCount() === cellCount(), misses: progress.missCount,
                             found: solvedCount(), total: cellCount() };
    saveStats(stats);
  }

  // The "words found" chart: one bar per result like "9/9" or "7/9" (Sunday's 4x4 is out of 16).
  // Days saved before this chart existed only know won/lost: a win means every word was found.
  function foundOf(iso, day) {
    if (day.found != null) return { found: day.found, total: day.total };
    if (!day.won) return null; // an old loss: we don't know how many were found
    const p = puzzleFor(iso);
    const total = p.rows.length * p.cols.length;
    return { found: total, total };
  }
  const foundLabel = (r) => r.found + "/" + r.total;

  function computeStats() {
    const days = loadStats().days, dates = Object.keys(days).sort();
    const bars = {};
    let wins = 0, bestStreak = 0, streak = 0, previous = null;
    dates.forEach((iso) => {
      const day = days[iso];
      if (day.won) wins++;
      const result = foundOf(iso, day);
      if (result) bars[foundLabel(result)] = (bars[foundLabel(result)] || 0) + 1;
      const dayAfterPrevious = previous && (fromIso(iso) - fromIso(previous)) === 864e5; // one day in milliseconds
      streak = day.won ? (dayAfterPrevious && streak > 0 ? streak + 1 : 1) : 0;
      if (streak > bestStreak) bestStreak = streak;
      previous = iso;
    });
    if (!bars["9/9"]) bars["9/9"] = 0; // always show the full-grid row

    // Current streak: wins in a row ending today, or yesterday if today isn't played yet.
    let currentStreak = 0;
    const cursor = new Date(realToday);
    if (!days[toIso(cursor)]) cursor.setDate(cursor.getDate() - 1);
    while (days[toIso(cursor)] && days[toIso(cursor)].won) { currentStreak++; cursor.setDate(cursor.getDate() - 1); }

    const today = days[realTodayIso];
    return {
      played: dates.length,
      winPercent: dates.length ? Math.round(wins / dates.length * 100) : 0,
      currentStreak, bestStreak, bars,
      todayLabel: today && foundOf(realTodayIso, today) ? foundLabel(foundOf(realTodayIso, today)) : null
    };
  }

  function statsHTML() {
    const stats = computeStats();
    const number = (value, label) => `<div><b>${value}</b><span>${label}</span></div>`;
    // Best results first: by share of the grid found, then by size (16/16 above 9/9).
    const order = Object.keys(stats.bars).sort((a, b) => {
      const [fa, ta] = a.split("/").map(Number), [fb, tb] = b.split("/").map(Number);
      return fb / tb - fa / ta || tb - ta;
    });
    const tallest = Math.max(1, ...order.map((bar) => stats.bars[bar]));

    return '<div class="stats-nums">' +
        number(stats.played, "Played") + number(stats.winPercent, "Win %") +
        number(stats.currentStreak, "Current streak") + number(stats.bestStreak, "Best streak") +
      "</div>" +
      '<div class="dist"><h3>Words found</h3>' +
        order.map((bar) => {
          const width = Math.max(8, Math.round(stats.bars[bar] / tallest * 100));
          return `<div class="dist-row"><span class="lbl">${bar}</span>` +
            `<div><div class="dist-bar${bar === stats.todayLabel ? " today" : ""}" style="width:${width}%">${stats.bars[bar]}</div></div></div>`;
        }).join("") +
      "</div>" +
      (stats.played ? "" : '<p class="stats-note">Finish today\'s puzzle to start your streak.</p>');
  }

  // ---------------------------------------------------------------------------
  // 9. Dialogs and theme
  // ---------------------------------------------------------------------------

  function openStats() { $("statsBody").innerHTML = statsHTML(); $("statsDialog").showModal(); }

  function openRarityGuide() {
    $("tierList").innerHTML = Engine.rarityTiers.map((tier) => {
      const [answer, first, second] = RARITY_EXAMPLES[tier.id];
      return `<div class="tier rar-${tier.id}">` +
        `<div class="mini"><b>${answer}</b><span>${first}<br>${second}</span></div>` +
        `<div><h3>${tier.label}</h3><p>${tier.desc}</p></div></div>`;
    }).join("");
    $("rarityGuide").showModal();
  }

  // Light is the default. A small script in index.html applies the saved theme before the page first shows.
  function isDark() { return document.documentElement.getAttribute("data-theme") === "dark"; }
  function syncThemeLabel() {
    $("themeBtn").setAttribute("aria-label", isDark() ? "Switch to light mode" : "Switch to dark mode");
  }
  function toggleTheme() {
    const dark = !isDark();
    if (dark) document.documentElement.setAttribute("data-theme", "dark");
    else document.documentElement.removeAttribute("data-theme");
    try { localStorage.setItem(STORE.theme, dark ? "dark" : "light"); } catch (e) {}
    syncThemeLabel();
  }

  // ---------------------------------------------------------------------------
  // 10. Admin mode
  // ---------------------------------------------------------------------------
  // Turn on with ?admin in the URL, or tap the logo 5 times. Stays on until Exit.
  // This is a convenience for testing, not security: anyone can read answers in the page source.

  function setAdmin(on) {
    admin.on = on;
    if (!on) { admin.showAnswers = false; admin.peekCell = null; $("peek").hidden = true; }
    save(STORE.admin, on);
    renderAdmin(); renderGrid();
  }

  function renderAdmin() {
    $("admin").hidden = !admin.on;
    if (!admin.on) return;
    $("adDate").value = shownIso;
    $("adShow").checked = admin.showAnswers;
    const a = analysis();
    const source = !puzzle.generated ? "Hand-written"
      : (puzzle.locked ? "Locked" : "Generated live") + (puzzle.onTarget === false ? " (off difficulty target)" : "");
    $("adStats").innerHTML = [
      source,
      plural(a.solutions, "full solution") + (a.capped ? "+" : ""),
      plural(a.forced, "one-answer cell"),
      plural(a.trapCells, "trap cell")
    ].join(" · ");
  }

  function adminGoTo(iso) { openDate(iso); renderAdmin(); }
  function adminShiftDay(days) {
    const date = new Date(shownDate);
    date.setDate(date.getDate() + days);
    adminGoTo(toIso(date));
  }

  // "Show answers": what an open cell shows instead of being empty.
  function adminAnswerHTML(i) {
    const others = analysis().cells[i].cands.length - 1;
    return `<div class="w key">${keyAnswer(i)}</div>` + (others
      ? `<div class="c alts more${admin.peekCell === i ? " on" : ""}" data-peek="${i}" title="See all accepted answers">+${plural(others, "other")}</div>`
      : '<div class="c alts">only answer</div>');
  }

  // The list of every accepted answer for one cell. Clicking the same cell again closes it.
  function togglePeek(i) {
    if (admin.peekCell === i) return hidePeek();
    admin.peekCell = i;
    const cell = analysis().cells[i];
    const answerKey = [].concat(...puzzle.answers);
    const words = [cell.answer].concat(cell.cands.filter((word) => word !== cell.answer)); // the key first

    $("peek").innerHTML =
      `<div class="peek-head"><b>${cellName(i)}: ${cell.cands.length} accepted</b>` +
      '<button class="peek-close" id="peekClose" aria-label="Close">×</button></div><ul>' +
      words.map((word) => {
        const isKey = word === cell.answer, neededAt = answerKey.indexOf(word);
        return `<li class="${isKey ? "is-key" : ""}"><span class="pw">${word}</span>` +
          `<span class="pc">${Engine.compound(rowHeader(i), word)} · ${Engine.compound(colHeader(i), word)}</span>` +
          rarityBadge(Engine.rarity(rowHeader(i), colHeader(i), word, cell.answer)) +
          (!isKey && neededAt >= 0 ? `<span class="badge trap">needed in ${cellName(neededAt)}</span>` : "") + "</li>";
      }).join("") + "</ul>";
    $("peek").hidden = false;
    $("peekClose").onclick = hidePeek;
    renderGrid();
  }
  function hidePeek() { admin.peekCell = null; $("peek").hidden = true; renderGrid(); }

  // ---------------------------------------------------------------------------
  // 11. Wiring
  // ---------------------------------------------------------------------------

  // The grid
  $("grid").addEventListener("click", (e) => {
    const peekLink = e.target.closest("[data-peek]");
    if (peekLink) { e.stopPropagation(); togglePeek(+peekLink.dataset.peek); return; }
    const trash = e.target.closest("[data-takeout]");
    if (trash) { e.stopPropagation(); selected = +trash.dataset.takeout; takeOutSelected(); return; }
    const cell = e.target.closest(".cell");
    if (cell && !cell.disabled) select(+cell.dataset.i);
  });

  // The entry box
  $("form").addEventListener("submit", (e) => { e.preventDefault(); guess(); });
  $("hintBtn").onclick = useHint;
  $("input").addEventListener("input", () => { setMessage("", ""); renderEntry(); });
  $("input").addEventListener("keydown", (e) => {
    // Up and down always move between cells. Left and right only do when the box is empty,
    // so they still move the text cursor while typing.
    const steps = { ArrowUp: [-1, 0], ArrowDown: [1, 0] };
    if (!e.target.value) { steps.ArrowLeft = [0, -1]; steps.ArrowRight = [0, 1]; }
    const step = steps[e.key];
    if (step) { e.preventDefault(); move(step[0], step[1]); }
  });

  // Header buttons, dialogs, footer
  $("statsBtn").onclick = openStats;
  $("themeBtn").onclick = toggleTheme;
  $("helpBtn").onclick = () => $("help").showModal();
  $("legendBtn").onclick = openRarityGuide;
  $("helpRarity").onclick = (e) => { e.preventDefault(); $("help").close(); openRarityGuide(); };
  document.querySelectorAll("[data-close]").forEach((button) => {
    button.onclick = () => button.closest("dialog").close();
  });
  $("resetBtn").onclick = resetPuzzle;

  // Admin panel
  $("adPrev").onclick = () => adminShiftDay(-1);
  $("adNext").onclick = () => adminShiftDay(1);
  $("adToday").onclick = () => adminGoTo(realTodayIso);
  $("adDate").onchange = (e) => { if (e.target.value) adminGoTo(e.target.value); };
  $("adShow").onchange = (e) => { admin.showAnswers = e.target.checked; if (!admin.showAnswers) hidePeek(); renderGrid(); };
  $("adReset").onclick = () => { resetPuzzle(); renderAdmin(); };
  $("adExit").onclick = () => { setAdmin(false); toast("Admin off"); };

  // Five quick taps on the logo switch admin mode on or off.
  let logoTaps = 0, logoTapTimer = null;
  document.querySelector("h1").addEventListener("click", () => {
    logoTaps++;
    clearTimeout(logoTapTimer);
    logoTapTimer = setTimeout(() => { logoTaps = 0; }, 1500);
    if (logoTaps >= 5) { logoTaps = 0; setAdmin(!admin.on); toast(admin.on ? "Admin on" : "Admin off"); }
  });

  // ---------------------------------------------------------------------------
  // 12. Start
  // ---------------------------------------------------------------------------

  try { if (new URLSearchParams(location.search).has("admin")) save(STORE.admin, true); } catch (e) {}
  admin.on = !!load(STORE.admin, false);

  syncThemeLabel();
  openDate(dateFromUrl() || realTodayIso);
  renderAdmin();

  // First visit: show how to play.
  if (!admin.on && !load(STORE.seenHelp, false)) { $("help").showModal(); save(STORE.seenHelp, true); }
})();
