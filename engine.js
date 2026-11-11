// Overlap — the rules of the game.
// No page code in here: this file runs in the browser (game.js) and in node (tools/).
//
// Vocabulary
//   header      a word on the edge of the grid: { word: "SUN", dir: "pre" | "post" }
//                 pre:  the header comes first    SUN + LIGHT = sunlight
//                 post: the header comes second   FOOT + BALL = football
//   compound    a header joined with a word ("sunlight", "fire drill")
//   candidate   a word that makes a compound with both of a cell's headers
//   answer key  the one intended solution of a puzzle (puzzle.answers)
//   common      an everyday compound. Obscure ones count as guesses but are never in an answer key
//   puzzle      { date, day, title, note, rows: [header], cols: [header], answers: [[word]] }
//
// Contents
//   1. Word index        build() turns words.js into fast lookups
//   2. Lookups           compound(), candidates()
//   3. Puzzle analysis   analyse(): solutions, one-answer cells, traps
//   4. Rarity            rarity(): how unexpected an answer is
//   5. Daily generator   generate(): the grid for a date
var OverlapEngine = (function () {

  // ---------------------------------------------------------------------------
  // 1. Word index
  // ---------------------------------------------------------------------------

  let index = null;     // "SUN|LIGHT" -> { display: "sunlight", common: true }
  let partners = null;  // partners.pre.SUN = { all: Set of words that follow SUN, common: Set of the everyday ones }
                        // partners.post.BALL = the same for words that come before BALL
  let pairings = null;  // LIGHT -> how many headers it makes a common compound with

  // Short connecting words make dull answer keys (backup, handout). Valid as guesses, never as keys or headers.
  const FILLER_WORDS = { UP: 1, OUT: 1, DOWN: 1, IN: 1, OFF: 1, OVER: 1, ON: 1, BY: 1, SOME: 1, ANY: 1, TO: 1, GO: 1, COME: 1, SET: 1 };

  // " sun-Light " -> "SUNLIGHT"
  function norm(s) { return String(s || "").toUpperCase().replace(/[^A-Z]/g, ""); }

  // words.js marks a word with "~" (written as two words) and/or "?" (obscure).
  function parseEntry(raw) {
    let word = raw, phrase = false, obscure = false;
    while (word && (word[0] === "~" || word[0] === "?")) {
      if (word[0] === "~") phrase = true; else obscure = true;
      word = word.slice(1);
    }
    return { word, phrase, obscure };
  }

  function addCompound(first, second, phrase, obscure) {
    const A = norm(first), B = norm(second);
    if (!A || !B || A === B) return;
    const key = A + "|" + B;
    const display = (phrase ? first + " " + second : first + second).toLowerCase().replace(/-/g, "");
    const existing = index[key];
    if (!existing) { index[key] = { display, common: !obscure }; return; }
    // Listed twice (under both of its words): prefer the one-word form, and common wins over obscure.
    if (!phrase) existing.display = display;
    if (!obscure) existing.common = true;
  }

  // The REVIEW section of words.js: drop bad pairs, show some as two words, demote others.
  function applyReview(review) {
    if (!review) return;
    const eachPair = (list, change) => {
      String(list || "").split(/\s+/).filter(Boolean).forEach((pair) => {
        const parts = pair.split("+"), key = norm(parts[0]) + "|" + norm(parts[1]);
        if (index[key]) change(key, parts);
      });
    };
    eachPair(review.remove, (key) => { delete index[key]; });
    eachPair(review.phrase, (key, parts) => { index[key].display = (parts[0] + " " + parts[1]).toLowerCase(); });
    eachPair(review.closed, (key, parts) => { index[key].display = (parts[0] + parts[1]).toLowerCase(); });
    eachPair(review.obscure, (key) => { index[key].common = false; });
  }

  // Call once with OVERLAP_WORDS before using anything else. Returns the index (used by tools/export.js).
  function build(words) {
    index = {};
    const wordsOf = (list) => list.split(/\s+/).filter(Boolean).map(parseEntry);
    Object.keys(words.PRE).forEach((header) => {
      wordsOf(words.PRE[header]).forEach((e) => addCompound(header, e.word, e.phrase, e.obscure));
    });
    Object.keys(words.POST).forEach((header) => {
      wordsOf(words.POST[header]).forEach((e) => addCompound(e.word, header, e.phrase, e.obscure));
    });
    applyReview(words.REVIEW);

    partners = { pre: {}, post: {} };
    const partnersOf = (dir, header) => partners[dir][header] || (partners[dir][header] = { all: new Set(), common: new Set() });
    Object.keys(index).forEach((key) => {
      const [first, second] = key.split("|"), common = index[key].common;
      const after = partnersOf("pre", first); after.all.add(second); if (common) after.common.add(second);
      const before = partnersOf("post", second); before.all.add(first); if (common) before.common.add(first);
    });

    pairings = {};
    ["pre", "post"].forEach((dir) => {
      Object.keys(partners[dir]).forEach((header) => {
        partners[dir][header].common.forEach((word) => { pairings[word] = (pairings[word] || 0) + 1; });
      });
    });
    return index;
  }

  // ---------------------------------------------------------------------------
  // 2. Lookups
  // ---------------------------------------------------------------------------

  function entryFor(header, word) {
    const W = norm(word);
    return index[header.dir === "post" ? W + "|" + header.word : header.word + "|" + W];
  }

  // The compound's display form ("sunlight", "fire drill"), or null if it isn't one.
  function compound(header, word) { const e = entryFor(header, word); return e ? e.display : null; }

  function isCommon(header, word) { const e = entryFor(header, word); return !!(e && e.common); }

  function partnerSet(header, which) {
    const entry = partners[header.dir === "post" ? "post" : "pre"][header.word];
    return entry ? entry[which] : new Set();
  }
  function inBoth(a, b) {
    const small = a.size > b.size ? b : a, big = small === a ? b : a;
    const out = [];
    small.forEach((word) => { if (big.has(word)) out.push(word); });
    return out.sort();
  }

  // Every listed word that works with both headers: what the game accepts in that cell.
  function candidates(rowHeader, colHeader) {
    return inBoth(partnerSet(rowHeader, "all"), partnerSet(colHeader, "all"));
  }

  // Words fit to be a generated answer key: common compounds only, no filler words, not one of the grid's headers.
  function keyCandidates(rowHeader, colHeader, headerWords) {
    return inBoth(partnerSet(rowHeader, "common"), partnerSet(colHeader, "common"))
      .filter((word) => !FILLER_WORDS[word] && !headerWords[word]);
  }

  // ---------------------------------------------------------------------------
  // 3. Puzzle analysis
  // ---------------------------------------------------------------------------

  // Returns:
  //   cells      [{ r, c, cands: every accepted word, answer: the key's word }], row by row
  //   solutions  how many ways the whole grid can be filled without repeating a word (counting stops at `limit`)
  //   capped     true if the count hit the limit
  //   forced     how many cells have only one accepted word
  //   traps      [{ r, c, word, neededAt }]: the cell accepts a word that the key needs somewhere else
  //   trapCells  how many cells have at least one trap
  //   problems   reasons the puzzle is broken (empty when it is fine)
  function analyse(puzzle, limit) {
    limit = limit || 100000;
    const rows = puzzle.rows, cols = puzzle.cols;
    const cells = [], problems = [];
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < cols.length; c++) {
      cells.push({ r, c, cands: candidates(rows[r], cols[c]), answer: norm(puzzle.answers[r][c]) });
    }

    cells.forEach((cell) => {
      const where = rows[cell.r].word + " / " + cols[cell.c].word;
      if (!cell.cands.includes(cell.answer)) problems.push("Answer " + cell.answer + " is not valid for " + where);
      if (!cell.cands.length) problems.push("No valid answer at all for " + where);
    });
    const key = cells.map((cell) => cell.answer);
    if (new Set(key).size !== key.length) problems.push("Answer key repeats a word");

    // Count full solutions by trying every word in every cell, tightest cells first.
    const order = cells.slice().sort((a, b) => a.cands.length - b.cands.length);
    const used = {};
    let solutions = 0;
    (function fill(i) {
      if (solutions >= limit) return;
      if (i === order.length) { solutions++; return; }
      order[i].cands.forEach((word) => {
        if (used[word] || solutions >= limit) return;
        used[word] = true; fill(i + 1); used[word] = false;
      });
    })(0);

    const traps = [];
    cells.forEach((cell, i) => {
      cell.cands.forEach((word) => {
        const j = key.indexOf(word);
        if (j >= 0 && j !== i) traps.push({ r: cell.r, c: cell.c, word, neededAt: { r: cells[j].r, c: cells[j].c } });
      });
    });
    const forced = cells.filter((cell) => cell.cands.length === 1).length;
    const trapCells = new Set(traps.map((t) => t.r + "," + t.c)).size;

    return { cells, solutions, capped: solutions >= limit, traps, trapCells, forced, problems };
  }

  // ---------------------------------------------------------------------------
  // 4. Rarity
  // ---------------------------------------------------------------------------
  // An estimate until there's real player data (then: the share of players who gave this answer).

  const RARITY_TIERS = [
    { id: "common",   label: "Common",     desc: "The intended answer. Most players find this one." },
    { id: "uncommon", label: "Uncommon",   desc: "Another answer that works. An everyday word that fits lots of headers." },
    { id: "rare",     label: "Rare",       desc: "A less obvious word that still makes two everyday compounds." },
    { id: "ultra",    label: "Ultra rare", desc: "A deep cut. At least one side is an unusual compound." }
  ];
  const EVERYDAY_PAIRINGS = 8; // a word that pairs with this many headers or more counts as "everyday"

  // The rarity tier id of `word` in a cell whose intended answer is `keyWord`.
  function rarity(rowHeader, colHeader, word, keyWord) {
    const W = norm(word);
    if (W === norm(keyWord)) return "common";
    if (!isCommon(rowHeader, W) || !isCommon(colHeader, W)) return "ultra";
    return (pairings[W] || 0) >= EVERYDAY_PAIRINGS ? "uncommon" : "rare";
  }

  // ---------------------------------------------------------------------------
  // 5. Daily generator
  // ---------------------------------------------------------------------------
  // Everything random below comes from a number sequence seeded by the date, so the same
  // date always produces the same grid for every player. Changing the ORDER in which
  // random numbers are drawn changes every unlocked puzzle, so edit this section with care
  // (node tools/check.js generate shows the result).

  // Difficulty by weekday (0 = Sunday).
  //   size          grid is size × size
  //   dirs          header directions: "pre", "post" or "mixed"
  //   minPartners   a header needs at least this many common compounds
  //   minKeyCands   every cell needs at least this many possible key words
  //   ok            the difficulty target, checked against analyse()
  const TIERS = [
    { name: "Sun", title: "The Big One", note: "A 4×4 grid. Start with the cells that have only one answer.",
      size: 4, dirs: "pre", minPartners: 10, minKeyCands: 1, ok: (a) => a.forced >= 1 && a.solutions >= 2 },
    { name: "Mon", title: "Warm-up", note: "Common headers. Every header comes before the word you write.",
      size: 3, dirs: "pre", minPartners: 10, minKeyCands: 2, ok: (a) => a.solutions >= 60 && a.forced === 0 },
    { name: "Tue", title: "Steady", note: "Every header comes before the word you write.",
      size: 3, dirs: "pre", minPartners: 7, minKeyCands: 1, ok: (a) => a.solutions >= 15 },
    { name: "Wed", title: "Trap Day", note: "",
      size: 3, dirs: "pre", minPartners: 5, minKeyCands: 1, ok: (a) => a.forced >= 1 && a.trapCells >= 3 && a.solutions <= 150 },
    { name: "Thu", title: "Tangle", note: "",
      size: 3, dirs: "pre", minPartners: 5, minKeyCands: 1, ok: (a) => a.forced >= 2 && a.trapCells >= 3 && a.solutions <= 40 },
    { name: "Fri", title: "Flipped", note: "Headers come after the word you write: ___BALL, ___MAN.",
      size: 3, dirs: "post", minPartners: 6, minKeyCands: 1, ok: (a) => a.solutions >= 3 },
    { name: "Sat", title: "Mixed Signals", note: "Directions are mixed. Watch which side of each header the dot is on.",
      size: 3, dirs: "mixed", minPartners: 6, minKeyCands: 1, ok: (a) => a.solutions >= 2 }
  ];

  // --- seeded random numbers ---

  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  // Returns a function that gives the next number between 0 and 1 in the sequence for this seed.
  function seededRandom(seed) {
    let a = hash(seed);
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Random order that pushes very common words (LIGHT, MAN, BACK...) toward the back,
  // so they still appear but don't dominate every grid.
  function varietyOrder(words, rand, strength) {
    return words
      .map((word) => ({ word, score: rand() + strength * Math.log(1 + (pairings[word] || 0)) }))
      .sort((a, b) => a.score - b.score)
      .map((x) => x.word);
  }
  // One random word, with very common words less likely.
  function weightedPick(words, rand) {
    const weights = words.map((word) => 1 / Math.sqrt(1 + (pairings[word] || 0)));
    const total = weights.reduce((sum, w) => sum + w, 0);
    let x = rand() * total;
    for (let i = 0; i < words.length; i++) { x -= weights[i]; if (x <= 0) return words[i]; }
    return words[words.length - 1];
  }

  // --- the steps of building one grid ---

  // Every word that could be a header in this direction.
  function headerPool(dir, minPartners) {
    const map = partners[dir];
    return Object.keys(map)
      .filter((h) => !FILLER_WORDS[h] && h.length >= 3 && map[h].common.size >= minPartners)
      .sort();
  }

  // A direction for each header: rows first, then columns.
  function pickDirs(tier, rand) {
    const dirs = [];
    for (let i = 0; i < tier.size * 2; i++) dirs.push(tier.dirs === "mixed" ? (rand() < 0.5 ? "pre" : "post") : tier.dirs);
    if (tier.dirs === "mixed") { // make sure both directions appear among rows and among columns
      dirs[0] = "pre"; dirs[1] = "post"; dirs[tier.size] = "post"; dirs[tier.size + 1] = "pre";
    }
    return dirs;
  }

  // Rows are picked at random. Each column is then the first word (in variety order) that
  // leaves every cell in that column with enough possible key words.
  // Returns { rows, cols, headerWords } or null if this attempt doesn't link up.
  function pickHeaders(tier, dirs, pools, rand, notRecent) {
    const size = tier.size, headerWords = {}, rows = [], cols = [];
    for (let i = 0; i < size; i++) {
      const word = weightedPick(pools[dirs[i]], rand);
      if (!word || headerWords[word]) return null;
      headerWords[word] = 1; rows.push({ word, dir: dirs[i] });
    }
    for (let j = 0; j < size; j++) {
      const dir = dirs[size + j];
      const col = varietyOrder(pools[dir], rand, 0.6)
        .filter((word) => !headerWords[word])
        .map((word) => ({ word, dir }))
        .find((header) => {
          const taken = Object.assign({ [header.word]: 1 }, headerWords);
          return rows.every((row) => keyCandidates(row, header, taken).filter(notRecent).length >= tier.minKeyCands);
        });
      if (!col) return null;
      headerWords[col.word] = 1; cols.push(col);
    }
    return { rows, cols, headerWords };
  }

  // Choose one word per cell with no repeats, from common compounds only.
  // Words used in recent days (avoid) are a last resort. Returns answers[r][c], or null if impossible.
  function pickAnswerKey(rows, cols, headerWords, rand, avoid) {
    const size = rows.length, cells = [];
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      const ordered = varietyOrder(keyCandidates(rows[r], cols[c], headerWords), rand, 0.6);
      cells.push({ options: ordered.filter((w) => !avoid[w]).concat(ordered.filter((w) => avoid[w])), pick: null });
    }
    const order = cells.slice().sort((a, b) => a.options.length - b.options.length); // tightest cells first
    const taken = {};
    const fill = (i) => {
      if (i === order.length) return true;
      return order[i].options.some((word) => {
        if (taken[word]) return false;
        taken[word] = 1; order[i].pick = word;
        if (fill(i + 1)) return true;
        delete taken[word];
        return false;
      });
    };
    if (!fill(0)) return null;

    const answers = [];
    for (let r = 0; r < size; r++) answers.push(cells.slice(r * size, (r + 1) * size).map((cell) => cell.pick));
    return answers;
  }

  // The puzzle for a date ("2026-11-21"), or null if none could be built.
  // opts (all optional):
  //   weekday   use another weekday's difficulty (0 = Sunday)
  //   avoid     { WORD: true } words used in recent days: never a header, an answer only as a last resort
  //   attempts  how many grids to try (default 4000)
  //   strict    only use very well-connected headers
  function generate(dateStr, opts) {
    opts = opts || {};
    const date = new Date(dateStr + "T12:00:00");
    const tier = TIERS[opts.weekday != null ? opts.weekday : date.getDay()];
    const rand = seededRandom("overlap:" + dateStr + ":" + tier.name);
    const minPartners = opts.strict ? Math.max(tier.minPartners, 12) : tier.minPartners;
    const avoid = opts.avoid || {};
    const notRecent = (word) => !avoid[word];
    const pools = {
      pre: headerPool("pre", minPartners).filter(notRecent),
      post: headerPool("post", minPartners).filter(notRecent)
    };
    const attempts = opts.attempts || 4000;
    let fallback = null;

    for (let attempt = 0; attempt < attempts; attempt++) {
      const dirs = pickDirs(tier, rand);
      const headers = pickHeaders(tier, dirs, pools, rand, notRecent);
      if (!headers) continue;
      const answers = pickAnswerKey(headers.rows, headers.cols, headers.headerWords, rand, avoid);
      if (!answers) continue;

      const puzzle = { day: tier.name, title: tier.title, note: tier.note, rows: headers.rows, cols: headers.cols,
        answers, generated: true, date: dateStr };
      const analysis = analyse(puzzle, 2000);
      if (analysis.problems.length) continue;
      if (tier.ok(analysis)) { puzzle.onTarget = true; return puzzle; }
      if (!fallback) { puzzle.onTarget = false; fallback = puzzle; }
    }

    if (fallback) return fallback; // solvable, just not quite on the difficulty target
    if (opts.avoid) return null;   // the caller decides how far to relax the avoid list
    // Nothing found: retry with only well-connected headers, which always link up.
    if (!opts.strict) return generate(dateStr, { weekday: opts.weekday, attempts, strict: true });
    return null;
  }

  return {
    build, norm,
    compound, isCommon, candidates,
    analyse,
    rarity, rarityTiers: RARITY_TIERS,
    generate, tiers: TIERS
  };
})();

if (typeof module !== "undefined") module.exports = OverlapEngine;
