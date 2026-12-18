// Overlap — the game page.
//
// The view and controller: turns taps and typing into moves on the game state and draws the
// page from it. The rules live elsewhere, and none of them touch the DOM:
//   engine.js      which compounds exist, analysing and generating puzzles
//   state.js       one game: guesses, hints, attempts, when it's over
//   stats.js       streaks and the words-found chart
//   dates.js       ISO date helpers
//   storage.js     localStorage, failing quietly
//   dictionary.js  Wiktionary lookups
// The page's elements are in index.html and their looks in styles.css.
//
// Contents
//    1. Setup              modules, small DOM helpers
//    2. Which day          the date on screen, finding its puzzle
//    3. Page state         the game on screen, the selected cell, admin mode
//    4. Moves              select, guess, hint, reset
//    5. Drawing the page   hearts, timer, grid, typing, feedback
//    6. Results            end-of-game panel, answer review, sharing, countdown
//    7. Stats
//    8. Dialogs and theme  how to play, definitions, light / dark
//    9. Admin mode         browse dates, show answers
//   10. Wiring             connect buttons and keys to the functions above
//   11. Start
(function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // 1. Setup
  // ---------------------------------------------------------------------------

  const Engine = OverlapEngine, State = OverlapState, Stats = OverlapStats;
  const Dates = OverlapDates, Store = OverlapStorage, Dictionary = OverlapDictionary;
  const { plural, hintPattern } = State;
  Engine.build(OVERLAP_WORDS);

  // Hand-written puzzles first, then locked generated days (tools/lock.js). Any other date is generated live.
  const DATED_PUZZLES = OVERLAP_PUZZLES.concat(typeof OVERLAP_LOCKED !== "undefined" ? OVERLAP_LOCKED : []);

  const $ = (id) => document.getElementById(id);
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  const TOAST_MS = 1800;
  const LOGO_TAPS_FOR_ADMIN = 5, LOGO_TAP_WINDOW_MS = 1500;

  // ---------------------------------------------------------------------------
  // 2. Which day
  // ---------------------------------------------------------------------------

  const todayIso = Dates.today();
  // Phone or tablet: gets the game's own keyboard (Hard) or the word bank in its place (Easy). An iPad with a trackpad or keyboard
  // case reports a fine pointer and calls itself a Mac, but a Mac has no touch points, so check for those too.
  const touch = window.matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
  let shownIso;                                     // the date on screen
  const isPreview = () => shownIso !== todayIso;    // ?date= and admin mode can show another day
  let mini = false;                                 // showing the day's 2×2 mini instead of the daily
  let wantsMini = false;                            // opened with the mini link (which turns Hard mode on)
  // Streaks and stats come from today's daily only: not previews of other days, not the mini.
  const countsForStats = () => !isPreview() && !mini;

  // For testing, ?date=2026-11-20 previews another day.
  function dateFromUrl() {
    try { const q = new URLSearchParams(location.search).get("date"); return Dates.isIso(q) ? q : null; } catch (e) { return null; }
  }
  // The mini is in testing: only the test link (?mini=MINI_CODE) opens it, and there's no button for it.
  // After one visit, plain ?mini works in that browser too (and always in admin mode). Not a real secret: the code is readable here.
  // Hard mode only: the link turns Hard mode on. Switching to Easy goes back to the daily.
  const MINI_CODE = "1aa46c";
  const hasMiniAccess = () => admin.on || !!Store.load(Store.KEYS.miniAccess, false);
  // ?mini=MINI_CODE opens the day's mini (and remembers access); plain ?mini works once you have access.
  function miniFromUrl() {
    try {
      const q = new URLSearchParams(location.search);
      if (!q.has("mini")) return false;
      if (q.get("mini") === MINI_CODE) Store.save(Store.KEYS.miniAccess, true);
      return hasMiniAccess();
    } catch (e) { return false; }
  }

  // A puzzle dated that day wins. Otherwise the generator builds one from the date,
  // so every player gets the same grid.
  function puzzleFor(iso) {
    return DATED_PUZZLES.find((p) => p.date === iso) || Engine.generate(iso) || DATED_PUZZLES[0];
  }

  // The day's mini: a 2×2 built from the date, sharing no words with that day's daily.
  const minis = {};
  function miniFor(iso) { return minis[iso] || (minis[iso] = Engine.generateMini(iso, puzzleFor(iso))); }

  function openDate(iso, asMini) {
    shownIso = Dates.toIso(Dates.fromIso(iso)); // normalises e.g. 2026-02-30
    const miniPuzzle = asMini ? miniFor(shownIso) : null;
    mini = !!miniPuzzle;
    document.body.classList.toggle("is-mini", mini);
    openPuzzle(miniPuzzle || puzzleFor(shownIso));
  }

  // ---------------------------------------------------------------------------
  // 3. Page state
  // ---------------------------------------------------------------------------

  let game;                 // OverlapState for the puzzle on screen
  let selected = null;      // number of the selected cell, or null
  let drafts = {};          // words typed but not guessed yet, by cell number. They stay in their cell.
  const admin = { on: false, showAnswers: false, peekCell: null };

  const progressKey = () => State.storageKey(shownIso, game.puzzle);
  const saveProgress = () => Store.save(progressKey(), game.progress);
  const draftsKey = () => progressKey() + ":drafts";
  const saveDrafts = () => Store.save(draftsKey(), drafts);

  function openPuzzle(puzzle) {
    game = State.create(Engine, puzzle, Store.load(State.storageKey(shownIso, puzzle), null));
    selected = null;
    drafts = Store.load(draftsKey(), {}) || {};
    bankWords = game.bank;
    bankOpen = false;
    heartsShown = null;
    if (admin.peekCell != null) { admin.peekCell = null; $("peek").hidden = true; }
    renderAll();
    if (!game.isOver()) selectFirstOpen();
  }

  // ---------------------------------------------------------------------------
  // 4. Moves
  // ---------------------------------------------------------------------------

  const focusInput = () => $("input").focus({ preventScroll: true });
  // After a guess: empty the box and forget this cell's draft.
  const clearInput = () => {
    $("input").value = "";
    if (selected !== null && drafts[selected]) { delete drafts[selected]; saveDrafts(); }
  };
  // Moving to a cell: put back whatever was typed there before.
  const loadDraft = () => { $("input").value = selected === null ? "" : drafts[selected] || ""; };

  function select(i) {
    if (game.isOver()) return;
    if (i === selected && !game.cell(i).word) return focusInput(); // same empty cell: keep what is typed
    selected = i;
    setMessage("", "");
    loadDraft();
    renderGrid(); renderEntry();
    if (!game.cell(i).word) focusInput();
  }

  // Select the first unsolved cell at or after `from`, wrapping around.
  function selectFirstOpen(from) {
    selected = game.firstOpen(from);
    loadDraft();
    if (selected !== null) renderGrid();
    renderEntry();
  }

  // Arrow keys: step to the next unsolved cell in that direction, wrapping around.
  function move(rowStep, colStep) {
    if (selected === null) return selectFirstOpen();
    const next = game.step(selected, rowStep, colStep);
    if (next !== null) select(next);
  }

  // A guess our word list can't place (a missing compound like "smoke shop") is checked in Wiktionary first.
  // If every missing compound is real, it's a free bonus word instead of a miss. Slow or offline: a normal miss.
  let checking = false;
  const guessOpts = () => ({ lifeBack: gameMode() === "hard" });   // Hard mode: a new bonus word gives a life back
  function guess() {
    if (selected === null || game.isOver() || checking) return;
    const at = selected, raw = $("input").value;
    const missing = game.missingCompounds(at, raw);
    if (!missing) return applyGuess(at, game.guess(at, raw, guessOpts()));
    checking = true;
    setMessage(`Checking the dictionary for ${Engine.norm(raw)}…`, "info");
    Dictionary.realCompounds(missing).then((answer) => {
      checking = false;
      if (game.isOver()) return;
      if (answer.error) return applyGuess(at, game.guess(at, raw, guessOpts()));
      if (answer.missing) return applyGuess(at, game.guess(at, raw, Object.assign(guessOpts(), { checked: true })), answer.missing);
      const found = answer.found;
      // Logged so the word list can grow: these are real compounds our list is missing.
      track("dictionary_word", { puzzle_date: game.puzzle.date, word: Engine.norm(raw),
        row: game.rowHeader(at).word, col: game.colHeader(at).word, found: Object.values(found).join(", ") });
      applyGuess(at, game.dictionaryBonus(at, raw, found, guessOpts()));
    });
  }

  // notWords (optional): the pairs the dictionary checked and doesn't have, e.g. ["horsetable"].
  function applyGuess(at, outcome, notWords) {
    if (outcome.type !== "empty") hideBonus();
    if (outcome.type !== "empty") Store.save(Store.KEYS.guessedOnce, true);
    if (outcome.type !== "empty" && mode === "easy" && !playedEasy()) Store.save(easyKey(), true);
    const word = outcome.word;

    switch (outcome.type) {
      case "empty":
        return;

      case "used": // answers can't repeat: explain, no attempt used
        setMessage(`${word} is already used in ${game.cellName(outcome.cell)}` +
          (outcome.onlyAnswer ? ", where it's the only answer" : "") + ". Answers can't be repeated.", "info");
        animate(outcome.cell, "pop");
        return;

      case "retried": // same wrong word in the same cell: no attempt used
        toast("You already guessed this word", true);
        setMessage(`You already guessed ${word} here.`, "info");
        animate(at, "shake");
        clearInput(); renderEntry();
        return;

      case "stranded": // right word, but another cell needs it: no attempt used
        setMessage(outcome.only
          // Don't say which cell needs it: that would give away an answer.
          ? `${word} works here, but it can't be used here. Another cell needs it.`
          : `${word} works here, but it can't be used here. It would leave another cell without an answer.`, "info");
        clearInput(); renderEntry();
        return;

      case "unknown": { // not in our word list at all: free, and logged so the list can grow
        const row = game.rowHeader(at).word, col = game.colHeader(at).word;
        setMessage(notWords
          ? `${notInDictionary(notWords)} No attempt used.`
          : `We don't have ${word} with ${row} or ${col} in our word list. No attempt used.`, "info");
        if (notWords) toast("This word doesn't exist", true);
        track("not_in_list", { puzzle_date: game.puzzle.date, word, row, col });
        animate(at, "shake");
        clearInput(); renderEntry();
        return;
      }

      case "bonus": // fits, but isn't in the word bank: a bonus word. Doesn't fill the square, no attempt used
        saveProgress();
        if (outcome.isNew) {
          showBonus(word, outcome.compounds, outcome.lifeBack);
          if (outcome.lifeBack) renderStatus();
          track("bonus_word", { puzzle_date: game.puzzle.date, life_back: !!outcome.lifeBack, from_dictionary: !!outcome.fromDictionary });
          setMessage("", "");
        } else {
          setMessage(`You already found ${word} as a bonus word. It doesn't fill the square.`, "info");
        }
        animate(at, "shake");
        clearInput(); renderEntry();
        return;

      case "hit":
        setMessage(`✓ ${outcome.compounds[0]} + ${outcome.compounds[1]}`, "good");
        break;

      case "miss": {
        const row = game.rowHeader(at).word, col = game.colHeader(at).word;
        const why = outcome.rowWorks ? `${row} works, ${col} doesn't`
          : outcome.colWorks ? `${col} works, ${row} doesn't`
          : "Neither header makes a word with it";
        setMessage(`✗ ${word}: ${why}.` + (notWords ? " " + notInDictionary(notWords) : ""), "bad");
        if (notWords) toast("This word doesn't exist", true);
        break;
      }
    }

    saveProgress();
    clearInput();
    if (outcome.over) return showGameOver(at);

    renderStatus();
    if (outcome.type === "hit") {
      selectFirstOpen(at + 1);
      animate(at, "pop");
      focusInput();
    } else {
      renderGrid(); renderEntry();
      animate(at, "shake");
      focusInput();
    }
  }

  function useHint() {
    if (selected === null) return;
    const hint = game.useHint(selected);
    if (!hint) return;
    saveProgress();
    renderStatus(); renderGrid(); renderEntry();
    // Phones and tablets show the hint only in the square (the line of text crowded the space above the keys).
    if (!touch) setMessage(`Hint: ${hintPattern(hint)} (${hint.word.length} letters). That used an attempt.`, "info");
    focusInput();
  }


  // The end of a game, in three beats: the last move lands (heart empties, the cell shakes or pops),
  // then the board reacts (missed answers flip in one by one, or solved cells hop and confetti bursts),
  // then the results card rises in and the page scrolls to it. Reduced motion: straight to the results.
  // Sends an event to Google Analytics (the tag is in index.html). Does nothing if it's blocked.
  const track = (name, params) => { try { window.gtag && window.gtag("event", name, params); } catch (e) {} };

  function showGameOver(at) {
    const won = game.isWon();
    track("game_end", { result: won ? "won" : "lost", puzzle_date: game.puzzle.date, mode: gameMode() });
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    selected = null;
    $("input").blur();
    $("grid").classList.toggle("ending", !won && !calm);   // keeps the missed answers hidden until they flip in
    renderStatus(); renderEntry(); renderGrid();
    animate(at, won ? "pop" : "shake");

    setTimeout(() => {
      const grid = $("grid"), results = $("results");
      grid.classList.remove("ending");
      grid.classList.add(won ? "won" : "lost");
      results.classList.add("enter");
      renderAll();
      if (won && !calm) confetti();
      setTimeout(() => results.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" }), calm ? 0 : won ? 1000 : 1300);
      setTimeout(() => { grid.classList.remove("won", "lost"); results.classList.remove("enter"); }, 3000);
    }, calm ? 0 : won ? 400 : 750);
  }

  // A burst of confetti in the game's colors, drawn on a canvas over the page, gone after a few seconds.
  function confetti() {
    const canvas = document.createElement("canvas");
    canvas.className = "confetti";
    document.body.append(canvas);
    const ctx = canvas.getContext("2d"), dpr = window.devicePixelRatio || 1;
    const w = canvas.width = innerWidth * dpr, h = canvas.height = innerHeight * dpr;
    // A bright rainbow led by the game's pink. These read well on both the light and dark themes.
    const colors = ["#E784A8", "#FF6B8B", "#FF9F5A", "#FFD23F", "#7BD389", "#3EC1D3", "#5B8DEF", "#A77BF3"];
    const boardBox = $("grid").getBoundingClientRect();
    // Two bursts, from the board's top-left and top-right corners, shooting up and outward.
    const fromY = boardBox.top * dpr;
    const bits = Array.from({ length: 160 }, (_, n) => {
      const left = n % 2 === 0, out = left ? -1 : 1;
      const fromX = (left ? boardBox.left : boardBox.right) * dpr;
      // Narrow screens (phones): the board almost touches the edges, so aim mostly up and a little inward,
      // or the confetti flies straight off-screen.
      const spread = innerWidth < 600 ? -.35 + Math.random() * .7 : .3 + Math.random() * .8;
      const angle = -Math.PI / 2 + out * spread, speed = (7 + Math.random() * 10) * dpr;
      return { x: fromX, y: fromY, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, spin: Math.random() * 6,
        turn: (Math.random() - .5) * .3, size: (5 + Math.random() * 6) * dpr, color: colors[Math.floor(Math.random() * colors.length)],
        round: Math.random() < .3 };
    });
    const start = performance.now();
    (function frame(now) {
      const t = now - start;
      ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = Math.max(0, Math.min(1, (3200 - t) / 800));
      bits.forEach((b) => {
        b.vy += .32 * dpr; b.vx *= .985; b.vy *= .985; b.x += b.vx; b.y += b.vy; b.spin += b.turn;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.spin); ctx.fillStyle = b.color;
        if (b.round) { ctx.beginPath(); ctx.arc(0, 0, b.size / 2.4, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2 * Math.abs(Math.cos(b.spin)) + 1);
        ctx.restore();
      });
      if (t < 3200) requestAnimationFrame(frame); else canvas.remove();
    })(start);
  }

  function resetPuzzle() {
    Store.forget(progressKey());
    Store.forget(draftsKey());
    openPuzzle(game.puzzle);
    toast("Puzzle reset");
  }

  // ---------------------------------------------------------------------------
  // 5. Drawing the page
  // ---------------------------------------------------------------------------
  // Each render function rebuilds one part of the page from the state above.

  function renderAll() {
    $("helpGuesses").textContent = game.ATTEMPTS;
    $("date").textContent = (mini ? "Mini · " : "") + Dates.fromIso(shownIso).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) +
      (shownIso > todayIso ? " · preview" : shownIso < todayIso ? " · archive" : "");
    renderStatus(); renderTimer(); renderGrid(); renderEntry();
    if (game.isOver()) recordResult();
    renderResults();
  }

  // --- attempts: 6 hearts ---
  // Filled hearts are attempts left; each wrong word or hint empties one, from the right.
  // The heart that was just lost shrinks away.
  const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.5"/></svg>';   // lives are drawn as dots
  let heartsShown = null;
  function renderStatus() {
    const left = game.attemptsLeft();
    let html = "";
    for (let i = 0; i < game.ATTEMPTS; i++) {
      const justLost = heartsShown !== null && i < heartsShown && i >= left;
      const justGained = heartsShown !== null && i >= heartsShown && i < left;
      html += `<span class="heart ${i < left ? "full" : "lost"}${justLost ? " just-lost" : ""}${justGained ? " just-gained" : ""}">${HEART}</span>`;
    }
    heartsShown = left;
    $("pips").innerHTML = html;
    $("pips").setAttribute("aria-label", `${left} of ${game.ATTEMPTS} attempts left`);
  }

  // --- the timer ---
  // Counts up while the puzzle is being played. Pauses when the page is hidden or a dialog is open.
  // Saved with the progress, so it carries on after a reload. Old finished games have no time to show.
  const TIMER_SAVE_EVERY = 5; // seconds
  function renderTimer() {
    $("timerText").textContent = State.formatTime(game.progress.seconds);
    $("timer").hidden = game.isOver() && !game.progress.seconds;
  }
  function tickTimer() {
    if (game.isOver() || document.hidden || document.querySelector("dialog[open]")) return;
    game.tick();
    renderTimer();
    if (game.progress.seconds % TIMER_SAVE_EVERY === 0) saveProgress();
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
    return `<div class="hdr ${side}${long}" role="${role}" style="--n:${header.word.length}">${headerHTML(header)}</div>`;
  }

  function renderGrid() {
    const grid = $("grid"), { puzzle, rowCount, colCount } = game;
    grid.className = "grid n" + rowCount;
    grid.style.gridTemplateColumns = `minmax(64px, 0.9fr) repeat(${colCount}, 1fr)`;
    let html = `<div class="corner">${game.solvedCount()}/${game.cellCount()} <br>solved</div>`;
    html += puzzle.cols.map((header) => headerCellHTML(header, "col")).join("");
    puzzle.rows.forEach((header, r) => {
      html += headerCellHTML(header, "row");
      for (let c = 0; c < colCount; c++) html += cellHTML(r * colCount + c);
    });
    grid.innerHTML = html;
    placeInput();
  }

  // A word with both of its compounds underneath.
  function wordHTML(i, word, extraClass) {
    const [withRow, withCol] = game.compounds(i, word);
    return `<div class="w${extraClass || ""}" style="--n:${word.length}">${word}</div><div class="c cmp">${withRow}<br>${withCol}</div>`;
  }

  function cellHTML(i) {
    const cell = game.cell(i), over = game.isOver();
    const classes = ["cell"];
    const marks = (cell.hint && !cell.word ? `<div class="hintpat">${hintPattern(cell.hint)}</div>` : "") +
      (cell.misses.length ? `<div class="tries">${"×".repeat(cell.misses.length)}</div>` : "");
    let inner;

    if (cell.word) {
      classes.push("solved", game.usedHint(i) ? "hinted" : "correct");
      inner = wordHTML(i, cell.word);
    } else if (admin.showAnswers) {
      inner = adminAnswerHTML(i) + marks;
    } else if (over) {
      classes.push("revealed"); // show the answer with both compounds, so the player sees why it works
      inner = wordHTML(i, game.keyAnswer(i));
    } else {
      inner = marks;
      // A word typed here earlier but not guessed yet: shown faintly until the player comes back.
      const draft = selected === i ? "" : Engine.norm(drafts[i] || "");
      if (draft) {
        classes.push("drafted");
        inner += `<div class="w draft${draft.length >= 10 ? " long" : ""}" style="--n:${draft.length}">${draft}</div>`;
      }
    }

    if (selected === i) classes.push("sel");
    if (selected === i && !cell.word && !over) { classes.push("typing"); inner += typedHTML(); }

    // A solved square, or any square after the game, opens one card: the definitions for its word
    // (yours, or the answer you missed).
    const shownWord = cell.word || (over ? game.keyAnswer(i) : "");
    if (shownWord) classes.push("lookup");
    const label = game.cellName(i) + (cell.word ? `, solved: ${cell.word}${game.usedHint(i) ? ", with a hint" : ""}`
      : over ? `, answer: ${shownWord}` : drafts[i] ? `, typed ${Engine.norm(drafts[i])}, not guessed` : ", empty") +
      (shownWord ? ". Tap for definitions" : "");
    return `<button class="${classes.join(" ")}" data-i="${i}" style="--i:${i}" role="gridcell" aria-label="${label}"` +
      `${shownWord ? ` data-def="${i}" data-word="${shownWord}" title="See definitions"` : ""}>${inner}</button>`;
  }

  // --- typing in the selected cell ---
  // The real input is invisible. It takes the keys, and the cell draws the letters and a cursor.

  function typedHTML() {
    const word = Engine.norm($("input").value);
    return `<div class="w typed${word.length >= 10 ? " long" : ""}" style="--n:${Math.max(word.length, 1)}">${word}<i class="caret"></i></div>`;
  }
  function renderTyped() {
    const typed = $("grid").querySelector(".typed");
    if (typed) typed.outerHTML = typedHTML();
  }
  // Keep the input over the selected cell, so a phone scrolls to the right place when its keyboard opens.
  function placeInput() {
    const input = $("input"), cellEl = $("grid").querySelector(".cell.sel");
    if (!cellEl) return;
    input.style.left = cellEl.offsetLeft + "px"; input.style.top = cellEl.offsetTop + "px";
    input.style.width = cellEl.offsetWidth + "px"; input.style.height = cellEl.offsetHeight + "px";
  }

  // --- the words being made, and the Hint and Guess buttons ---

  // "SUN" + word, or word + "BALL", with a blank until something is typed.
  function previewHTML(header, word) {
    const typed = `<b class="${word ? "" : "blank"}">${word || "____"}</b>`;
    return header.dir === "post" ? `<span>${typed}${header.word}</span>` : `<span>${header.word}${typed}</span>`;
  }

  function renderEntry() { renderEntryParts(); renderBank(); }

  function renderEntryParts() {
    const input = $("input"), button = $("go"), hintBtn = $("hintBtn"), clearBtn = $("clearBtn");
    clearBtn.hidden = true;
    $("preview").hidden = game.isOver();
    if (game.isOver()) { $("entry").hidden = true; input.disabled = true; return; }
    $("entry").hidden = false; $("form").hidden = false;

    hintBtn.hidden = true;
    if (selected === null) {
      $("preview").innerHTML = '<div class="hint">Tap a square to start.</div>';
      input.disabled = true; button.disabled = true;
      return;
    }

    // A solved cell (rare: tapping one opens its card instead of selecting it): just show its word.
    const placed = game.cell(selected).word;
    $("form").hidden = !!placed;
    if (placed) {
      input.disabled = true;
      $("preview").innerHTML = `<div class="hint">${placed} is placed here.</div>`;
      return;
    }

    const word = Engine.norm(input.value);
    showTypeTip(word);
    if (word && game.cell(selected).misses.includes(word)) setMessage(`You already guessed ${word} here.`, "info");
    renderTyped();
    $("preview").innerHTML = previewHTML(game.rowHeader(selected), word) + previewHTML(game.colHeader(selected), word);
    input.disabled = false; button.disabled = !word;
    hintBtn.hidden = mode !== "hard";   // Easy has the word bank instead; Hint is Hard only
    clearBtn.hidden = !(touch && mode !== "hard");   // phones in Easy: no keyboard, so Clear takes the word back out
    clearBtn.disabled = !word;
    hintBtn.disabled = !game.canHint(selected);
    hintBtn.title = game.attemptsLeft() <= 1 ? "Hints can't use your last attempt" : "Reveal a letter · uses 1 attempt";
  }

  // --- the word bank ---
  // 24 words: today's nine answers, a few other right answers and near-misses (Engine.wordBank). Tap a word to type it.
  // Only bank words count as answers, in Easy and in Hard (State.guess turns other words away for free).
  // Words already on the board are crossed out; words already guessed in the selected square are marked.
  // Where it shows:
  //   touch screens   under the buttons. Easy has no keyboard, only the bank; Hard has the keyboard, no bank
  //   big screens     a column beside the board, which can be collapsed
  //   small windows   the Words button by the timer opens it as a sheet from the bottom
  // Easy (the default) shows the word bank; Hard hides it. Switched in the menu and remembered.
  // A game counts as Hard only if every guess was made in Hard: one guess in Easy makes it an Easy game.
  let mode = Store.load(Store.KEYS.mode, "easy") === "hard" ? "hard" : "easy";
  const easyKey = () => progressKey() + ":easy";
  const playedEasy = () => !!Store.load(easyKey(), false);
  const gameMode = () => (mode === "easy" || playedEasy() ? "easy" : "hard");
  let bankWords = [], bankOpen = false;
  let bankFolded = !!Store.load(Store.KEYS.bankFolded, false);
  const bankSide = window.matchMedia("(min-width: 880px) and (min-height: 640px)");
  const bankPlace = () => (touch ? "inline" : bankSide.matches ? "side" : "sheet");
  function renderBank() {
    const box = $("bank"), over = game.isOver() || mode === "hard", place = bankPlace();
    document.documentElement.classList.toggle("hard", mode === "hard");
    document.documentElement.classList.toggle("easy", mode !== "hard");   // phones: no keyboard, the bank instead
    $("bankBtn").hidden = over || place !== "sheet";
    $("bankBtn").setAttribute("aria-expanded", String(bankOpen));
    box.hidden = over || (place === "sheet" && !bankOpen) || false;
    ["inline", "side", "sheet"].forEach((p) => box.classList.toggle(p, p === place));
    box.classList.toggle("folded", place === "side" && bankFolded);
    $("bankFold").setAttribute("aria-expanded", String(!bankFolded));
    $("bankFold").setAttribute("aria-label", bankFolded ? "Open today's words" : "Collapse today's words");
    $("bankShade").hidden = box.hidden || place !== "sheet";
    $("entry").classList.toggle("show-bank", !over && place === "inline");
    if (box.hidden) return;
    const placed = new Set();
    for (let i = 0; i < game.puzzle.answers.flat().length; i++) if (game.cell(i).word) placed.add(game.cell(i).word);
    const tried = selected === null ? [] : game.cell(selected).misses;
    const typed = Engine.norm($("input").value);
    // Shown in alphabetical order, so a word is easy to find.
    const chips = bankWords.slice().sort().map((w) => {
      const kind = placed.has(w) ? "used" : tried.includes(w) ? "tried" : typed === w ? "on" : "";
      const label = kind === "used" ? `${w}, already on the board` : kind === "tried" ? `${w}, already guessed here` : w;
      return `<button type="button" class="bank-w ${kind}" data-w="${w}" aria-label="${label}"${kind === "used" ? " disabled" : ""}>${w}</button>`;
    });
    $("bankWords").innerHTML = chips.join("");
    fitBankWords();
    markBankEnd();
  }
  // Phones: the bank scrolls inside its box. The bottom edge fades until you reach the last row.
  function markBankEnd() {
    const box = $("bankWords");
    box.classList.toggle("at-end", box.scrollTop + box.clientHeight >= box.scrollHeight - 2);
  }
  // Long words (FASHION, BREAKFAST) shrink their text a step at a time until they fit their box, down to 9px.
  function fitBankWords() {
    if (bankPlace() === "sheet") return;   // the sheet's pills grow to fit their word
    $("bankWords").querySelectorAll(".bank-w").forEach((b) => {
      let size = parseFloat(getComputedStyle(b).fontSize);
      while (b.scrollWidth > b.clientWidth && size > 9) b.style.fontSize = (size -= 0.5) + "px";
    });
  }
  function setBank(open) {
    bankOpen = open;
    if (open) track("word_bank_open", { puzzle_date: game.puzzle.date });
    renderBank();
    if (!open && selected !== null && !game.cell(selected).word) focusInput();
  }
  function setBankFolded(folded) {
    bankFolded = folded;
    Store.save(Store.KEYS.bankFolded, folded);
    if (!folded) track("word_bank_open", { puzzle_date: game.puzzle.date });
    renderBank();
  }
  function pickFromBank(word) {
    if (game.isOver()) return;
    if (selected === null || game.cell(selected).word) selectFirstOpen(selected === null ? 0 : selected);
    if (selected === null) return;
    if (game.cell(selected).misses.includes(word)) {
      setMessage(`You already guessed ${word} here.`, "info");
      animate(selected, "shake");
      return;
    }
    // Tapping the word that's already in the square takes it back out (phones in Easy have no keyboard to delete it).
    if (Engine.norm($("input").value) === word) return clearTyped();
    track("word_bank_pick", { puzzle_date: game.puzzle.date });
    $("input").value = word;
    $("input").dispatchEvent(new Event("input"));
    if (bankOpen && bankPlace() === "sheet") setBank(false);
    focusInput();
  }

  // Empty the selected square's typed word (the Clear button, or tapping the same bank word again).
  function clearTyped() {
    $("input").value = "";
    $("input").dispatchEvent(new Event("input"));
    focusInput();
  }

  // --- small feedback ---

  // The line by the buttons. kind: "good", "bad", "info" or "".
  // On a computer, until the first guess ever: a quiet tip under the buttons that typing works.
  // Phones and tablets don't need it: they have the game's keyboard.
  const TYPE_TIP = "Type your word, then press Enter ↵";
  function showTypeTip(word) {
    const box = $("msg");
    const want = !touch && !word && !Store.load(Store.KEYS.guessedOnce, false);
    if (want && !box.textContent) setMessage(TYPE_TIP, "info");
    else if (!want && box.textContent === TYPE_TIP) setMessage("", "");
  }

  function setMessage(text, kind) { const box = $("msg"); box.textContent = text; box.className = "msg " + (kind || ""); }

  // The bonus word card: a gold card at the top that stays until closed (✕) or the next guess.
  // ["horsetable"] -> 'We checked the dictionary: "horsetable" isn't a word.'
  function notInDictionary(words) {
    const quoted = words.map((w) => `"${w}"`);
    return `We checked the dictionary: ${quoted.join(" and ")} ${words.length > 1 ? "aren't words" : "isn't a word"}.`;
  }

  function showBonus(word, compounds, lifeBack) {
    $("bonusTitle").textContent = `✨ Bonus word: ${word}`;
    $("bonusCompounds").textContent = compounds.join(" · ");
    $("bonusNote").textContent = "Real word, but not one of today's words. It doesn't fill the square, and " +
      (lifeBack ? "you got a life back." : "no attempt was used.");
    $("bonusCard").classList.toggle("life-back", !!lifeBack);
    $("bonusCard").hidden = false;
  }
  function hideBonus() { $("bonusCard").hidden = true; }

  let toastTimer = null;
  // toast(text) shows at the top of the screen; toast(text, true) shows over the middle of the board.
  function toast(text, onBoard, ms) {
    const box = $("toast");
    box.classList.toggle("on-board", !!onBoard);
    if (onBoard) {
      const r = $("grid").getBoundingClientRect();
      box.style.left = r.left + r.width / 2 + "px";
      box.style.top = r.top + r.height / 2 + "px";
    } else {
      box.style.left = ""; box.style.top = "";
    }
    box.textContent = text; box.classList.add("show");
    clearTimeout(toastTimer); // a new toast restarts the timer instead of being cut short
    toastTimer = setTimeout(() => box.classList.remove("show"), ms || TOAST_MS);
  }

  // Play a cell animation: "pop" (placed / already used here) or "shake" (miss).
  function animate(i, name) {
    const cellEl = $("grid").querySelector('.cell[data-i="' + i + '"]');
    if (!cellEl) return;
    cellEl.classList.remove("shake");
    void cellEl.offsetWidth; // restarts the animation if it is already running
    cellEl.classList.add(name);
  }

  // ---------------------------------------------------------------------------
  // 6. Results
  // ---------------------------------------------------------------------------

  // Bonus words found this game, as a gold pill under the score. Nothing when there are none.
  function bonusChipHTML() {
    const found = game.progress.bonus;
    if (!found.length) return "";
    return `<div class="bonus-chip"><b>✨ ${plural(found.length, "bonus word")}</b> ${found.join(", ")}</div>`;
  }

  function renderResults() {
    const box = $("results");
    box.hidden = !game.isOver();
    if (!game.isOver()) return;

    const solved = game.solvedCount(), total = game.cellCount(), misses = game.progress.missCount;
    const headline = solved < total ? "Out of attempts."
      : misses === 0 ? "Flawless."
      : misses <= 1 ? "Nicely done."
      : "Got there.";

    box.innerHTML =
      `<h2>${headline}</h2>` +
      `<div class="sub">${solved} of ${total} solved · ${plural(misses, "miss", "misses")}</div>` +
      bonusChipHTML() +
      (countsForStats() && currentStreak() > 0 ? `<div class="streak-line">🔥 ${currentStreak()}-day streak</div>` : "") +
      `<div class="share" id="shareText">${shareHTML()}</div>` +
      '<div class="row-btns"><button class="primary" id="copyBtn">Copy result</button>' +
      (mini ? '<button class="ghost" id="toDailyBtn">Play the daily</button>' : "") + '</div>' +
      '<div class="countdown" id="countdown"></div>' +
      (!countsForStats() ? "" : `<div class="stats-block"><h3>Your stats</h3><div class="stats-wrap">${statsHTML()}</div></div>`) +
      reviewHTML();

    $("copyBtn").onclick = () => { track("copy_result", { puzzle_date: game.puzzle.date, mini }); copyShareText(); };
    if ($("toDailyBtn")) $("toDailyBtn").onclick = () => goToDate(todayIso);
    box.onclick = (e) => {
      const btn = e.target.closest("[data-def]");
      if (btn) showDefinitions(+btn.dataset.def, btn.dataset.word);
    };
    startCountdown();
  }

  // The answer review: one simple row per cell. Tap the book (or any word) for definitions.
  const reviewHTML = () =>
    `<div class="review"><h3>Today's answers</h3>${game.analysis().cells.map(reviewRowHTML).join("")}</div>`;

  const badge = (kind, text, title) => `<span class="badge ${kind}"${title ? ` title="${title}"` : ""}>${text}</span>`;

  // One row of the answer review: a colored dot (solved, hint, missed), the word and its cell,
  // then at most two quiet lines: other words that fit, and any trap.

  const BOOK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M3 6c2.8-1.4 5.8-1.4 9 .8 3.2-2.2 6.2-2.2 9-.8v12.5c-2.8-1.4-5.8-1.4-9 .8-3.2-2.2-6.2-2.2-9-.8z"/><path d="M12 6.8v12.5"/></svg>';

  // The two compounds a word makes in cell i, with the word itself picked out in darker text: HORSE<u>SHOE</u> · SNOW<u>SHOE</u>.
  function compoundsHTML(i, word) {
    const lower = word.toLowerCase();
    return [game.rowHeader(i), game.colHeader(i)].map((header) => {
      const text = Engine.compound(header, word);
      if (!text) return "";
      const at = header.dir === "pre" ? text.lastIndexOf(lower) : text.indexOf(lower);
      return at < 0 ? text : `${text.slice(0, at)}<u>${text.slice(at, at + lower.length)}</u>${text.slice(at + lower.length)}`;
    }).filter(Boolean).join('<span class="sep"> · </span>');
  }

  function reviewRowHTML(cell, i) {
    const mine = game.cell(i).word, intended = game.keyAnswer(i), shown = mine || intended;
    const state = !mine ? "missed" : game.usedHint(i) ? "hinted" : "solved";
    const trapWords = [...new Set(game.analysis().traps.filter((t) => t.r === cell.r && t.c === cell.c).map((t) => t.word))];
    const others = cell.cands.filter((word) => word !== mine && word !== intended && !trapWords.includes(word));

    // A word you can tap to see its two compounds in the dictionary.
    const chip = (word) => `<button class="chip" data-def="${i}" data-word="${word}">${word}</button>`;
    const lines = [];
    if (mine && mine !== intended) lines.push(`Key answer: ${chip(intended)}`);
    if (others.length) lines.push(`Also on today's list: ${others.map(chip).join(", ")}`);
    trapWords.forEach((word) => {
      const j = game.keyIndexOf(word);
      if (j >= 0) lines.push(`${chip(word)} fits too, but it's needed for <span class="k">${compoundsHTML(j, word)}</span>`);
    });
    const tag = !mine ? '<span class="rv-tag missed">missed</span>'
      : trapWords.length ? '<span class="rv-tag trap">trap</span>' : "";

    return `<div class="rv ${state}"><span class="rv-dot" aria-hidden="true"></span><div class="rv-main">` +
      `<div class="rv-top"><button class="ans" data-def="${i}" data-word="${shown}" aria-label="Definitions for ${shown}" title="See definitions">${shown}</button><span class="k">${compoundsHTML(i, shown)}</span>${tag}</div>` +
      lines.map((l) => `<div class="rv-line">${l}</div>`).join("") +
      `</div><button class="rv-def" data-def="${i}" data-word="${shown}" aria-label="Definitions for ${shown}" title="Definitions">${BOOK_ICON}</button></div>`;
  }

  // The share text on screen: same as what gets copied, minus the game's name (it's already
  // at the top of the page), and each square sits in its own box so there's a gap between squares and their edges are easy to see.
  function shareHTML() {
    const [title, ...rows] = gridShareText().split("\n");
    const row = (line) => `<div class="sq-row">${[...line].map((sq) => `<span>${sq}</span>`).join("")}</div>`;
    return `<div>${title.replace(/^Ooverlapp · /, "")}</div><div class="sq-grid">${rows.map(row).join("")}</div>`;
  }

  // The title line and the colored squares.
  function gridShareText() {
    return game.shareText(Dates.fromIso(shownIso).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      gameMode() === "hard" ? "Hard" : "Easy");
  }
  // What gets copied: the squares, then the streak (today's puzzle only) and a link so friends can play.
  function shareText() {
    const lines = [gridShareText()];
    if (countsForStats() && game.isWon() && currentStreak() > 1) lines.push(`🔥 ${currentStreak()}-day streak`);
    if (/^https?:$/.test(location.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) lines.push(location.host);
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
    const midnight = Dates.fromIso(Dates.addDays(todayIso, 1));
    const tick = () => {
      const box = $("countdown");
      if (!box) return clearInterval(countdownTimer);
      const msLeft = midnight - new Date(), seconds = Math.floor(msLeft / 1000);
      if (msLeft <= 0) {
        box.innerHTML = 'A new puzzle is ready. <button class="ghost" onclick="location.reload()">Play</button>';
        return clearInterval(countdownTimer);
      }
      box.innerHTML = `Next puzzle in<b>${Math.floor(seconds / 3600)}:${two(Math.floor(seconds % 3600 / 60))}:${two(seconds % 60)}</b>`;
    };
    clearInterval(countdownTimer);
    tick();
    countdownTimer = setInterval(tick, 1000);
  }

  // ---------------------------------------------------------------------------
  // 7. Stats
  // ---------------------------------------------------------------------------
  // Only the real day's puzzle counts (not previews of other dates).

  let statsInMemory = null; // keeps stats for this visit if the browser won't store them
  function loadStats() { return Store.load(Store.KEYS.stats, null) || statsInMemory || Stats.empty(); }

  function recordResult() {
    if (!countsForStats()) return;
    const stats = loadStats();
    if (!Stats.record(stats, shownIso, Object.assign(game.result(), { mode: gameMode() }))) return;
    statsInMemory = stats;
    Store.save(Store.KEYS.stats, stats);
  }

  const statsGridSize = (iso) => { const p = puzzleFor(iso); return p.rows.length * p.cols.length; };
  // Current streak across both modes (for the results panel, the share text and the nudge).
  const currentStreak = () => Stats.summarize(loadStats(), todayIso, statsGridSize).currentStreak;

  // The stats, with All / Easy / Hard tabs. Tapping a tab redraws just this block (see the click handler below).
  function statsHTML(filter) {
    filter = filter || "all";
    const s = Stats.summarize(loadStats(), todayIso, statsGridSize, filter === "all" ? null : filter);
    const tab = (value, label) => `<button type="button" data-stats-filter="${value}" aria-pressed="${filter === value}">${label}</button>`;
    const number = (value, label) => `<div><b>${value}</b><span>${label}</span></div>`;
    const tallest = Math.max(1, ...s.bars.map((bar) => bar.count));

    return `<div class="stats-tabs" role="group" aria-label="Show stats for">${tab("all", "All")}${tab("easy", "Easy")}${tab("hard", "Hard")}</div>` +
      '<div class="stats-nums">' +
        number(s.played, "Played") + number(s.winPercent, "Win %") +
        number(s.currentStreak, "Current streak") + number(s.bestStreak, "Best streak") +
      "</div>" +
      '<div class="dist"><h3>Words found</h3>' +
        s.bars.map((bar) => {
          const width = Math.max(8, Math.round(bar.count / tallest * 100));
          return `<div class="dist-row"><span class="lbl">${bar.label}</span>` +
            `<div><div class="dist-bar${bar.label === s.todayLabel ? " today" : ""}" style="width:${width}%">${bar.count}</div></div></div>`;
        }).join("") +
      "</div>" +
      (s.played ? "" : `<p class="stats-note">${filter === "all" ? "Finish today's puzzle to start your streak." : `No ${filter === "hard" ? "Hard" : "Easy"} games yet.`}</p>`);
  }

  // ---------------------------------------------------------------------------
  // 8. Dialogs and theme
  // ---------------------------------------------------------------------------

  function openStats() { $("statsBody").innerHTML = `<div class="stats-wrap">${statsHTML()}</div>`; $("statsDialog").showModal(); }
  document.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-stats-filter]");
    if (tab) tab.closest(".stats-wrap").innerHTML = statsHTML(tab.dataset.statsFilter);
  });


  // The dictionary popup for a word in cell i: both of its compounds.
  // Definitions come from outside, so they are only ever inserted as plain text.
  function showDefinitions(i, word) {
    const body = $("defBody");
    body.textContent = "";
    $("defTitle").textContent = word;
    [game.rowHeader(i), game.colHeader(i)].forEach((header) => {
      const term = Engine.compound(header, word);
      if (!term) return;
      const last = header.dir === "pre" ? word : header.word;   // the compound's last part, if it has no page
      const text = el("div", "def-text", "Looking it up…");
      const link = el("a", null, "Wiktionary ↗");
      link.href = Dictionary.pageUrl(term); link.target = "_blank"; link.rel = "noopener";
      const block = el("div", "def");
      block.append(el("h3", null, term), text, link);
      body.append(block);

      Dictionary.lookUp(term, last).then((entry) => {
        text.textContent = "";
        if (!entry) { text.textContent = "No dictionary entry found."; return; }
        if (entry.error) { text.textContent = "Couldn't reach the dictionary just now. Close this and try again in a moment."; return; }
        if (entry.via) text.append(el("div", "def-via", `Also written “${entry.via}”`));
        if (entry.pluralOf) text.append(el("div", "def-via", `Plural of “${entry.pluralOf}”`));
        if (entry.partOf) text.append(el("div", "def-via", `No entry for “${term}” yet, so here's “${entry.partOf}”`));
        entry.senses.forEach((sense) => {
          const line = el("p");
          if (sense.pos) line.append(el("i", null, sense.pos.toLowerCase() + " "));
          line.append(sense.text);
          text.append(line);
        });
      });
    });
    $("defDialog").showModal();
  }

  // Easy / Hard, in the menu. Switching to Hard mid-game hides the bank right away, but the game still shares as Easy
  // if a guess was already made in Easy.
  function syncModeLabel() {
    $("modeBtn").setAttribute("aria-checked", String(mode === "hard"));   // the switch: on = Hard
  }
  function toggleMode() {
    mode = mode === "hard" ? "easy" : "hard";
    Store.save(Store.KEYS.mode, mode);
    if (mode === "hard") bankOpen = false;
    track("mode_change", { mode });
    syncModeLabel();
    renderEntry();   // shows or hides Hint and the word bank
    // The mini is Hard mode only.
    if (mode === "hard" && wantsMini && !mini) { goToDate(todayIso, true); return toast("Here's today's mini"); }
    if (mode === "easy" && mini) { goToDate(todayIso); return toast("The mini is Hard mode only. Back to the daily.", false, 3200); }
    if (mode === "hard" && playedEasy() && !game.isOver()) toast("Hard mode starts with your next puzzle. This one stays Easy.");
  }

  // Light is the default. A small script in index.html applies the saved theme before the page first shows.
  const isDark = () => document.documentElement.getAttribute("data-theme") === "dark";
  function syncThemeLabel() {
    $("themeBtn").setAttribute("aria-label", isDark() ? "Theme: dark. Switch to light" : "Theme: light. Switch to dark");
    $("themeName").textContent = isDark() ? "Dark" : "Light";
  }
  function toggleTheme() {
    const dark = !isDark();
    if (dark) document.documentElement.setAttribute("data-theme", "dark");
    else document.documentElement.removeAttribute("data-theme");
    Store.saveRaw(Store.KEYS.theme, dark ? "dark" : "light");
    syncThemeLabel();
  }

  // ---------------------------------------------------------------------------
  // Menu and puzzle archive
  // ---------------------------------------------------------------------------

  // Opens another day and puts it in the address, so a reload stays on it. Today has a plain address.
  function goToDate(iso, asMini) {
    openDate(iso, asMini);
    const query = [iso === todayIso ? "" : "date=" + iso, asMini ? "mini=" + MINI_CODE : ""].filter(Boolean).join("&");
    try { history.replaceState(null, "", query ? "?" + query : location.pathname); } catch (e) {}
  }

  function setMenu(open) {
    $("menu").hidden = !open;
    $("menuBtn").setAttribute("aria-expanded", String(open));
    if (!open) return;
    $("menuDailySub").textContent = shownIso === todayIso && !mini ? "Today's puzzle" : "Back to today's puzzle";
  }
  const menuThen = (fn) => () => { setMenu(false); fn(); };

  // A day's state, read from its saved progress: "won", "lost", "going" or "new".
  function dayState(iso) {
    const puzzle = puzzleFor(iso);
    const saved = Store.load(State.storageKey(iso, puzzle), null);
    if (!saved) return "new";
    const g = State.create(Engine, puzzle, saved);
    if (g.isOver()) return g.isWon() ? "won" : "lost";
    return g.attemptsUsed() || g.solvedCount() ? "going" : "new";
  }

  // The first day there's a puzzle for, up to yesterday, laid out as month calendars, oldest first.
  const ARCHIVE_START = DATED_PUZZLES.map((p) => p.date).filter(Boolean).sort()[0];
  function renderArchive() {
    const months = [];
    for (let iso = Dates.addDays(todayIso, -1); iso >= ARCHIVE_START; iso = Dates.addDays(iso, -1)) {
      const key = iso.slice(0, 7);
      if (!months.length || months[months.length - 1].key !== key) months.push({ key, days: [] });
      months[months.length - 1].days.push(iso);
    }
    months.reverse();   // oldest month first
    if (!months.length) { $("archiveBody").innerHTML = '<p class="archive-sub">No past puzzles yet. Come back tomorrow!</p>'; return; }
    $("archiveBody").innerHTML = months.map(({ key, days }) => {
      const first = Dates.fromIso(key + "-01");
      const label = first.toLocaleDateString(undefined, { month: "long", year: "numeric" });
      const lastDay = Math.max(...days.map((iso) => +iso.slice(8)));   // stop at the newest day, no empty weeks after it
      const have = new Set(days);
      let cells = "";
      for (let i = 0; i < first.getDay(); i++) cells += "<span></span>";
      for (let d = 1; d <= lastDay; d++) {
        const iso = key + "-" + String(d).padStart(2, "0");
        if (!have.has(iso)) { cells += `<span class="day off">${d}</span>`; continue; }
        const st = dayState(iso);
        const name = Dates.fromIso(iso).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
        const said = { won: "solved", lost: "out of tries", going: "started", new: "not played" }[st];
        cells += `<button class="day ${st}${iso === shownIso ? " here" : ""}" data-day="${iso}" aria-label="${name}, ${said}">${d}</button>`;
      }
      return `<section class="month"><h3>${label}</h3><div class="cal">` +
        ["S", "M", "T", "W", "T", "F", "S"].map((w) => `<span class="wk">${w}</span>`).join("") + cells + "</div></section>";
    }).join("");
  }
  function openArchive() { renderArchive(); $("archive").showModal(); }

  // ---------------------------------------------------------------------------
  // 9. Admin mode
  // ---------------------------------------------------------------------------
  // Turn on with ?admin in the URL, or tap the logo 5 times. Stays on until Exit.
  // This is a convenience for testing, not security: anyone can read answers in the page source.

  function setAdmin(on) {
    admin.on = on;
    if (!on) { admin.showAnswers = false; admin.peekCell = null; $("peek").hidden = true; }
    Store.save(Store.KEYS.admin, on);
    renderAdmin(); renderGrid();
  }

  function renderAdmin() {
    $("admin").hidden = !admin.on;
    if (!admin.on) return;
    $("adDate").value = shownIso;
    $("adShow").checked = admin.showAnswers;
    const a = game.analysis(), puzzle = game.puzzle;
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

  // "Show answers": what an open cell shows instead of being empty.
  function adminAnswerHTML(i) {
    const others = game.analysis().cells[i].cands.length - 1;
    return `<div class="w key">${game.keyAnswer(i)}</div>` + (others
      ? `<div class="c alts more${admin.peekCell === i ? " on" : ""}" data-peek="${i}" title="See all accepted answers">+${plural(others, "other")}</div>`
      : '<div class="c alts">only answer</div>');
  }

  // The list of every accepted answer for one cell. Clicking the same cell again closes it.
  function togglePeek(i) {
    if (admin.peekCell === i) return hidePeek();
    admin.peekCell = i;
    const cell = game.analysis().cells[i];
    const words = [cell.answer].concat(cell.cands.filter((word) => word !== cell.answer)); // the key first

    $("peek").innerHTML =
      `<div class="peek-head"><b>${game.cellName(i)}: ${cell.cands.length} accepted</b>` +
      '<button class="peek-close" id="peekClose" aria-label="Close">×</button></div><ul>' +
      words.map((word) => {
        const isKey = word === cell.answer, neededAt = game.keyIndexOf(word);
        const [withRow, withCol] = game.compounds(i, word);
        return `<li class="${isKey ? "is-key" : ""}"><span class="pw">${word}</span>` +
          `<span class="pc">${withRow} · ${withCol}</span>` +
          (!isKey && neededAt >= 0 ? badge("trap", "needed in " + game.cellName(neededAt)) : "") + "</li>";
      }).join("") + "</ul>";
    $("peek").hidden = false;
    $("peekClose").onclick = hidePeek;
    renderGrid();
  }
  function hidePeek() { admin.peekCell = null; $("peek").hidden = true; renderGrid(); }

  // ---------------------------------------------------------------------------
  // 10. Wiring
  // ---------------------------------------------------------------------------

  // The grid
  $("grid").addEventListener("click", (e) => {
    const peekLink = e.target.closest("[data-peek]");
    if (peekLink) { e.stopPropagation(); togglePeek(+peekLink.dataset.peek); return; }
    const cell = e.target.closest(".cell");
    // A solved square (or any square once the game is over): its definitions card
    if (cell && cell.dataset.def != null) return showDefinitions(+cell.dataset.def, cell.dataset.word);
    if (cell && !cell.disabled) select(+cell.dataset.i);
  });

  // Pressing a square or button must not take focus off the input: on a phone that would close
  // the keyboard and move the page under the player's finger.
  const keepFocus = (e) => { if (document.activeElement === $("input")) e.preventDefault(); };
  $("grid").addEventListener("mousedown", keepFocus);
  $("form").addEventListener("mousedown", keepFocus);
  new ResizeObserver(placeInput).observe($("grid"));

  // Typing a letter anywhere starts writing in the selected square.
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !/^[a-z]$/i.test(e.key)) return;
    if (document.querySelector("dialog[open]") || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
    if (!$("input").disabled) focusInput();
  });

  // On a phone, while the keyboard is open, shrink the board so it and the buttons stay in view.
  const view = window.visualViewport;
  const fullHeight = { w: 0, h: 0 };  // tallest the page has been at this width: the height with no keyboard
  function fitKeyboard() {
    if (!view) return;
    if (fullHeight.w !== window.innerWidth) { fullHeight.w = window.innerWidth; fullHeight.h = 0; }
    fullHeight.h = Math.max(fullHeight.h, view.height, window.innerHeight);
    const open = window.matchMedia("(pointer: coarse)").matches && document.activeElement === $("input") &&
      view.height < fullHeight.h - 150;
    const changed = document.body.classList.contains("kb") !== open;
    document.body.classList.toggle("kb", open);
    document.body.style.setProperty("--view-h", view.height + "px");
    if (open && changed) window.scrollTo(0, 0);
    placeInput();
  }
  if (view) view.addEventListener("resize", fitKeyboard);
  $("input").addEventListener("focus", fitKeyboard);
  $("input").addEventListener("blur", fitKeyboard);

  // The timer
  setInterval(tickTimer, 1000);
  const saveTime = () => { if (document.hidden && !game.isOver() && game.progress.seconds) saveProgress(); };
  document.addEventListener("visibilitychange", saveTime);

  // The typing
  $("form").addEventListener("submit", (e) => { e.preventDefault(); guess(); });
  $("hintBtn").onclick = useHint;
  $("clearBtn").onclick = clearTyped;
  $("clearBtn").addEventListener("pointerdown", (e) => e.preventDefault());   // keep focus on the board
  $("bonusClose").onclick = () => { hideBonus(); if (selected !== null && !game.isOver()) focusInput(); };
  $("bankBtn").onclick = () => setBank(!bankOpen);
  $("bankClose").onclick = () => setBank(false);
  $("bankFold").onclick = () => setBankFolded(!bankFolded);
  $("bank").querySelector(".bank-head h3").onclick = () => { if (bankPlace() === "side") setBankFolded(!bankFolded); };
  if (touch) $("entry").insertBefore($("bank"), $("keys"));   // on a touch screen the bank lives where the keyboard is
  $("bankShade").onclick = () => setBank(false);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && bankOpen) setBank(false); });
  bankSide.addEventListener("change", renderBank);
  // Re-fit long words once the game's font has loaded, and when the window changes size.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!$("bank").hidden) renderBank(); });
  window.addEventListener("resize", () => { if (!$("bank").hidden) renderBank(); });
  $("bankWords").addEventListener("pointerdown", (e) => e.preventDefault());   // keep focus on the board
  $("bankWords").addEventListener("scroll", markBankEnd, { passive: true });
  $("bank").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-w]");
    if (chip && !chip.disabled) pickFromBank(chip.dataset.w);
  });
  $("input").addEventListener("input", () => {
    if (selected !== null && !game.cell(selected).word) {
      const text = $("input").value;
      if (text) drafts[selected] = text; else delete drafts[selected];
      saveDrafts();
    }
    setMessage("", ""); renderEntry();
  });
  $("input").addEventListener("keydown", (e) => {
    // Up and down always move between cells. Left and right only do when nothing is typed.
    const steps = { ArrowUp: [-1, 0], ArrowDown: [1, 0] };
    if (!e.target.value) { steps.ArrowLeft = [0, -1]; steps.ArrowRight = [0, 1]; }
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home") e.preventDefault(); // the drawn cursor stays at the end
    const step = steps[e.key];
    if (step) { e.preventDefault(); move(step[0], step[1]); }
  });

  // The game's own keyboard. On a touch screen the phone's keyboard stays closed (inputmode="none"),
  // so the board keeps its size; these keys type into the same hidden input.
  document.documentElement.classList.toggle("touch", touch);
  if (touch) $("input").setAttribute("inputmode", "none");
  document.querySelectorAll(".key-row").forEach((row) => {
    row.innerHTML = row.textContent.trim().split(" ").map((k) => k === "⌫"
      ? '<button type="button" class="key wide" data-key="back" aria-label="Delete"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7z"/><path d="m12 9 5 6M17 9l-5 6"/></svg></button>'
      : `<button type="button" class="key" data-key="${k}">${k}</button>`).join("");
  });
  $("keys").addEventListener("pointerdown", (e) => e.preventDefault());   // keep focus (and the caret) on the board
  $("keys").addEventListener("click", (e) => {
    const key = e.target.closest("[data-key]");
    const input = $("input");
    if (!key || input.disabled) return;
    if (key.dataset.key === "back") input.value = input.value.slice(0, -1);
    else if (input.value.length < input.maxLength) input.value += key.dataset.key;
    input.dispatchEvent(new Event("input"));
    focusInput();
  });

  // Header buttons, dialogs, footer
  $("modeBtn").onclick = toggleMode;   // in the menu, like the theme
  syncModeLabel();
  $("themeBtn").onclick = toggleTheme;   // in the menu; the menu stays open so the change shows
  $("menuBtn").onclick = (e) => { e.stopPropagation(); setMenu($("menu").hidden); };
  document.addEventListener("click", (e) => { if (!$("menu").hidden && !$("menu").contains(e.target)) setMenu(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("menu").hidden) { setMenu(false); $("menuBtn").focus(); } });
  $("menuDaily").onclick = menuThen(() => goToDate(todayIso));
  $("menuArchive").onclick = menuThen(openArchive);
  $("menuStats").onclick = menuThen(openStats);
  $("menuHelp").onclick = menuThen(() => $("helpBtn").click());
  $("menuMaker").onclick = menuThen(() => { track("maker_open"); $("maker").showModal(); });
  document.querySelectorAll(".maker-link").forEach((a) => a.addEventListener("click", () => track("maker_link", { link: a.classList.contains("li") ? "linkedin" : "website" })));   // a card with links to rdchong.com and LinkedIn
  $("archiveBody").addEventListener("click", (e) => {
    const day = e.target.closest("[data-day]");
    if (!day) return;
    $("archive").close();
    goToDate(day.dataset.day);
  });
  $("helpBtn").onclick = () => $("help").showModal();
  document.querySelectorAll("[data-close]").forEach((button) => {
    button.onclick = () => button.closest("dialog").close();
  });

  // Admin panel
  $("adPrev").onclick = () => adminGoTo(Dates.addDays(shownIso, -1));
  $("adNext").onclick = () => adminGoTo(Dates.addDays(shownIso, 1));
  $("adToday").onclick = () => adminGoTo(todayIso);
  $("adDate").onchange = (e) => { if (e.target.value) adminGoTo(e.target.value); };
  $("adShow").onchange = (e) => { admin.showAnswers = e.target.checked; if (!admin.showAnswers) hidePeek(); renderGrid(); };
  $("adReset").onclick = () => { resetPuzzle(); renderAdmin(); };
  $("adExit").onclick = () => { setAdmin(false); toast("Admin off"); };

  // Five quick taps on the logo switch admin mode on or off.
  let logoTaps = 0, logoTapTimer = null;
  document.querySelector("h1").addEventListener("click", () => {
    logoTaps++;
    clearTimeout(logoTapTimer);
    logoTapTimer = setTimeout(() => { logoTaps = 0; }, LOGO_TAP_WINDOW_MS);
    if (logoTaps >= LOGO_TAPS_FOR_ADMIN) { logoTaps = 0; setAdmin(!admin.on); toast(admin.on ? "Admin on" : "Admin off"); }
  });

  // ---------------------------------------------------------------------------
  // 11. Start
  // ---------------------------------------------------------------------------

  try { if (new URLSearchParams(location.search).has("admin")) Store.save(Store.KEYS.admin, true); } catch (e) {}
  admin.on = !!Store.load(Store.KEYS.admin, false);

  syncThemeLabel();
  wantsMini = miniFromUrl();
  // The mini is Hard mode only, so the mini link turns Hard mode on (and keeps it on, like the menu switch).
  const switchedToHard = wantsMini && mode !== "hard";
  if (switchedToHard) {
    mode = "hard"; bankOpen = false;
    Store.save(Store.KEYS.mode, mode);
    track("mode_change", { mode, from: "mini_link" });
  }
  openDate(dateFromUrl() || todayIso, wantsMini);
  syncModeLabel();
  renderAdmin();

  if (switchedToHard) setTimeout(() => toast("Hard mode is on for the mini. You can switch back in the menu.", false, 4000), 400);
  // First visit: show how to play.
  if (!admin.on && !Store.load(Store.KEYS.seenHelp, false)) { $("help").showModal(); Store.save(Store.KEYS.seenHelp, true); }
  // A gentle nudge, once a day: you have a streak going and haven't finished today's puzzle yet.
  else if (countsForStats() && !game.isOver() && currentStreak() > 0 && Store.load(Store.KEYS.nudged, null) !== todayIso) {
    Store.save(Store.KEYS.nudged, todayIso);
    setTimeout(() => toast(`🔥 Keep your ${currentStreak()}-day streak going`), 600);
  }
})();
