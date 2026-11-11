// Overlap — answer checking, puzzle analysis and the daily generator.
// Works in the browser and in node.
// A header is { word: "SUN", dir: "pre" | "post" }.
//   pre:  header comes first  -> SUN + LIGHT = sunlight
//   post: header comes second -> FOOT + BALL = football
var OverlapEngine = (function () {
  var index = null;       // "A|B" -> { d: display, c: common? }
  var partnerSets = null; // { pre: {H: {all:Set, common:Set}}, post: {...} }
  var hub = null;         // word -> how many headers it pairs with; used to keep generated grids varied

  // Short connecting words make dull answer keys (backup, handout). Valid as guesses, never as keys or headers.
  var KEY_STOP = { UP: 1, OUT: 1, DOWN: 1, IN: 1, OFF: 1, OVER: 1, ON: 1, BY: 1, SOME: 1, ANY: 1, TO: 1, GO: 1, COME: 1, SET: 1 };

  function norm(s) { return String(s || "").toUpperCase().replace(/[^A-Z]/g, ""); }

  function parseEntry(w) {
    var phrase = false, obscure = false;
    while (w && (w[0] === "~" || w[0] === "?")) { if (w[0] === "~") phrase = true; else obscure = true; w = w.slice(1); }
    return { w: w, phrase: phrase, obscure: obscure };
  }

  function add(a, b, phrase, obscure) {
    var A = norm(a), B = norm(b);
    if (!A || !B || A === B) return;
    var key = A + "|" + B;
    var display = (phrase ? a + " " + b : a + b).toLowerCase().replace(/-/g, "");
    var prev = index[key];
    if (!prev) index[key] = { d: display, c: !obscure };
    else {
      if (!phrase) prev.d = display; // prefer the closed one-word form
      if (!obscure) prev.c = true;
    }
  }

  // Review pass from words.js: drop bad pairs, show some as two words, demote others.
  function applyReview(review) {
    if (!review) return;
    var each = function (list, fn) {
      String(list || "").split(/\s+/).filter(Boolean).forEach(function (pair) {
        var p = pair.split("+"), key = norm(p[0]) + "|" + norm(p[1]);
        if (index[key]) fn(key, p);
      });
    };
    each(review.remove, function (key) { delete index[key]; });
    each(review.phrase, function (key, p) { index[key].d = (p[0] + " " + p[1]).toLowerCase(); });
    each(review.closed, function (key, p) { index[key].d = (p[0] + p[1]).toLowerCase(); });
    each(review.obscure, function (key) { index[key].c = false; });
  }

  function partnerEntry(map, h) { return map[h] || (map[h] = { all: new Set(), common: new Set() }); }

  function build(words) {
    index = {};
    Object.keys(words.PRE).forEach(function (h) {
      words.PRE[h].split(/\s+/).filter(Boolean).forEach(function (raw) {
        var e = parseEntry(raw); add(h, e.w, e.phrase, e.obscure);
      });
    });
    Object.keys(words.POST).forEach(function (h) {
      words.POST[h].split(/\s+/).filter(Boolean).forEach(function (raw) {
        var e = parseEntry(raw); add(e.w, h, e.phrase, e.obscure);
      });
    });
    applyReview(words.REVIEW);
    partnerSets = { pre: {}, post: {} };
    Object.keys(index).forEach(function (k) {
      var p = k.split("|"), common = index[k].c;
      var a = partnerEntry(partnerSets.pre, p[0]); a.all.add(p[1]); if (common) a.common.add(p[1]);
      var b = partnerEntry(partnerSets.post, p[1]); b.all.add(p[0]); if (common) b.common.add(p[0]);
    });
    hub = {};
    ["pre", "post"].forEach(function (dir) {
      Object.keys(partnerSets[dir]).forEach(function (h) {
        partnerSets[dir][h].common.forEach(function (w) { hub[w] = (hub[w] || 0) + 1; });
      });
    });
    return index;
  }

  function keyFor(header, word) {
    var W = norm(word);
    return header.dir === "post" ? W + "|" + header.word : header.word + "|" + W;
  }
  // The compound's display form ("sunlight", "fire drill") or null.
  function compound(header, word) { var e = index[keyFor(header, word)]; return e ? e.d : null; }

  function pset(header, which) {
    var e = partnerSets[header.dir === "post" ? "post" : "pre"][header.word];
    return e ? e[which] : new Set();
  }
  function intersect(a, b) {
    var out = [];
    if (a.size > b.size) { var t = a; a = b; b = t; }
    a.forEach(function (w) { if (b.has(w)) out.push(w); });
    return out.sort();
  }
  // Every listed word that works with both headers.
  function candidates(rowH, colH) { return intersect(pset(rowH, "all"), pset(colH, "all")); }
  // Words fit to be a generated answer key: common compounds only, no filler words, not a header.
  function keyCandidates(rowH, colH, headerWords) {
    return intersect(pset(rowH, "common"), pset(colH, "common")).filter(function (w) {
      return !KEY_STOP[w] && !headerWords[w];
    });
  }

  // Analyse a puzzle: candidates per cell, number of complete distinct-word solutions,
  // whether the answer key is valid, and which cells are traps.
  function analyse(puzzle, limit) {
    limit = limit || 100000;
    var R = puzzle.rows, C = puzzle.cols, n = R.length, m = C.length;
    var cells = [], problems = [];
    for (var r = 0; r < n; r++) for (var c = 0; c < m; c++) {
      cells.push({ r: r, c: c, cands: candidates(R[r], C[c]), answer: norm(puzzle.answers[r][c]) });
    }
    cells.forEach(function (cell) {
      if (cell.cands.indexOf(cell.answer) < 0) problems.push("Answer " + cell.answer + " is not valid for " + R[cell.r].word + " / " + C[cell.c].word);
      if (!cell.cands.length) problems.push("No valid answer at all for " + R[cell.r].word + " / " + C[cell.c].word);
    });
    var key = cells.map(function (c) { return c.answer; });
    if (new Set(key).size !== key.length) problems.push("Answer key repeats a word");

    var order = cells.slice().sort(function (a, b) { return a.cands.length - b.cands.length; });
    var used = {}, count = 0;
    (function dfs(i) {
      if (count >= limit) return;
      if (i === order.length) { count++; return; }
      order[i].cands.forEach(function (w) {
        if (used[w] || count >= limit) return;
        used[w] = true; dfs(i + 1); used[w] = false;
      });
    })(0);

    // A trap: the cell accepts a word that the key needs somewhere else.
    var traps = [];
    cells.forEach(function (cell, i) {
      cell.cands.forEach(function (w) {
        var j = key.indexOf(w);
        if (j >= 0 && j !== i) traps.push({ r: cell.r, c: cell.c, word: w, neededAt: { r: cells[j].r, c: cells[j].c } });
      });
    });
    var forced = cells.filter(function (c) { return c.cands.length === 1; }).length;
    var trapCells = new Set(traps.map(function (t) { return t.r + "," + t.c; })).size;

    return { cells: cells, solutions: count, capped: count >= limit, traps: traps, trapCells: trapCells, forced: forced, problems: problems };
  }

  // ---------------- daily generator ----------------

  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seedStr) {
    var a = hash(seedStr);
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rand) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // Random order that pushes very common words (LIGHT, MAN, BACK...) toward the back,
  // so they still appear but don't dominate every grid.
  function varietyOrder(words, rand, strength) {
    return words.map(function (w) { return { w: w, s: rand() + strength * Math.log(1 + (hub[w] || 0)) }; })
      .sort(function (a, b) { return a.s - b.s; }).map(function (x) { return x.w; });
  }
  function weightedPick(words, rand) {
    var weights = words.map(function (w) { return 1 / Math.sqrt(1 + (hub[w] || 0)); });
    var total = weights.reduce(function (a, b) { return a + b; }, 0), x = rand() * total;
    for (var i = 0; i < words.length; i++) { x -= weights[i]; if (x <= 0) return words[i]; }
    return words[words.length - 1];
  }

  // Difficulty by weekday (0 = Sunday). Each rule is checked against the full analysis.
  var TIERS = [
    { name: "Sun", title: "The Big One", note: "A 4×4 grid. Start with the cells that have only one answer.",
      size: 4, dirs: "pre", minPartners: 10, minKeyCands: 1, ok: function (a) { return a.forced >= 1 && a.solutions >= 2; } },
    { name: "Mon", title: "Warm-up", note: "Common headers. Every header comes before the word you write.",
      size: 3, dirs: "pre", minPartners: 10, minKeyCands: 2, ok: function (a) { return a.solutions >= 60 && a.forced === 0; } },
    { name: "Tue", title: "Steady", note: "Every header comes before the word you write.",
      size: 3, dirs: "pre", minPartners: 7, minKeyCands: 1, ok: function (a) { return a.solutions >= 15; } },
    { name: "Wed", title: "Trap Day", note: "Trap cells. The obvious answer is often needed somewhere else.",
      size: 3, dirs: "pre", minPartners: 5, minKeyCands: 1, ok: function (a) { return a.forced >= 1 && a.trapCells >= 3 && a.solutions <= 150; } },
    { name: "Thu", title: "Tangle", note: "More traps. Find the cells with only one answer first.",
      size: 3, dirs: "pre", minPartners: 5, minKeyCands: 1, ok: function (a) { return a.forced >= 2 && a.trapCells >= 3 && a.solutions <= 40; } },
    { name: "Fri", title: "Flipped", note: "Headers come after the word you write: ___BALL, ___MAN.",
      size: 3, dirs: "post", minPartners: 6, minKeyCands: 1, ok: function (a) { return a.solutions >= 3; } },
    { name: "Sat", title: "Mixed Signals", note: "Directions are mixed. Watch which side of each header the dot is on.",
      size: 3, dirs: "mixed", minPartners: 6, minKeyCands: 1, ok: function (a) { return a.solutions >= 2; } }
  ];

  function pool(dir, minPartners) {
    var map = partnerSets[dir];
    return Object.keys(map).filter(function (h) {
      return !KEY_STOP[h] && h.length >= 3 && map[h].common.size >= minPartners;
    }).sort();
  }

  function pickDirs(tier, rand) {
    var n = tier.size * 2, dirs = [];
    for (var i = 0; i < n; i++) dirs.push(tier.dirs === "mixed" ? (rand() < 0.5 ? "pre" : "post") : tier.dirs);
    if (tier.dirs === "mixed") { // make sure both directions appear among rows and among columns
      dirs[0] = "pre"; dirs[1] = "post"; dirs[tier.size] = "post"; dirs[tier.size + 1] = "pre";
    }
    return dirs;
  }

  // Deterministic: the same date always produces the same grid for every player.
  function generate(dateStr, opts) {
    opts = opts || {};
    var d = new Date(dateStr + "T12:00:00");
    var tier = TIERS[opts.weekday != null ? opts.weekday : d.getDay()];
    var rand = rng("overlap:" + dateStr + ":" + tier.name);
    var minP = opts.strict ? Math.max(tier.minPartners, 12) : tier.minPartners;
    var avoid = opts.avoid || {}; // { WORD: true } used in recent days: never a header, answers only as a last resort
    var notRecent = function (h) { return !avoid[h]; };
    var pools = { pre: pool("pre", minP).filter(notRecent), post: pool("post", minP).filter(notRecent) };
    var size = tier.size, attempts = opts.attempts || 4000, fallback = null;

    for (var attempt = 0; attempt < attempts; attempt++) {
      var dirs = pickDirs(tier, rand), used = {}, rows = [], cols = [], fail = false;
      for (var i = 0; i < size && !fail; i++) {
        var p = pools[dirs[i]], h = weightedPick(p, rand);
        if (!h || used[h]) { fail = true; break; }
        used[h] = 1; rows.push({ word: h, dir: dirs[i] });
      }
      if (fail) continue;
      for (var j = 0; j < size && !fail; j++) {
        var dir = dirs[size + j], found = null, opts2 = varietyOrder(pools[dir], rand, 0.6);
        for (var k = 0; k < opts2.length && !found; k++) {
          var cand = { word: opts2[k], dir: dir };
          if (used[cand.word]) continue;
          var hw = {}; Object.keys(used).forEach(function (w) { hw[w] = 1; }); hw[cand.word] = 1;
          var okAll = rows.every(function (r) {
            return keyCandidates(r, cand, hw).filter(notRecent).length >= tier.minKeyCands;
          });
          if (okAll) found = cand;
        }
        if (!found) { fail = true; break; }
        used[found.word] = 1; cols.push(found);
      }
      if (fail) continue;

      // Pick an answer key from common compounds only.
      var headerWords = used, cells = [];
      for (var r = 0; r < size; r++) for (var c = 0; c < size; c++) {
        var ordered = varietyOrder(keyCandidates(rows[r], cols[c], headerWords), rand, 0.6);
        cells.push({ r: r, c: c, opts: ordered.filter(notRecent).concat(ordered.filter(function (w) { return avoid[w]; })) });
      }
      var order = cells.slice().sort(function (a, b) { return a.opts.length - b.opts.length; });
      var taken = {}, solved = false;
      (function dfs(x) {
        if (solved) return;
        if (x === order.length) { solved = true; return; }
        for (var y = 0; y < order[x].opts.length && !solved; y++) {
          var w = order[x].opts[y];
          if (taken[w]) continue;
          taken[w] = 1; order[x].pick = w; dfs(x + 1); if (!solved) delete taken[w];
        }
      })(0);
      if (!solved) continue;

      var answers = [];
      for (var rr = 0; rr < size; rr++) { answers.push([]); for (var cc = 0; cc < size; cc++) answers[rr].push(cells[rr * size + cc].pick); }
      var puzzle = { day: tier.name, title: tier.title, note: tier.note, rows: rows, cols: cols, answers: answers, generated: true, date: dateStr };
      var a = analyse(puzzle, 2000);
      if (a.problems.length) continue;
      if (tier.ok(a)) { puzzle.onTarget = true; return puzzle; }
      if (!fallback) { puzzle.onTarget = false; fallback = puzzle; }
    }
    if (fallback) return fallback; // solvable, just not quite on the difficulty target
    // Nothing found: retry with only well-connected headers, which always link up.
    if (opts.avoid) return null; // caller decides how far to relax the avoid list
    if (!opts.strict) return generate(dateStr, { weekday: opts.weekday, attempts: attempts, strict: true });
    return null;
  }

  // ---------------- rarity ----------------
  // An estimate until there's real player data (then: share of players who gave this answer).
  //   common    the intended answer: what most players will write
  //   uncommon  another answer that's an everyday, flexible word (pairs with many headers)
  //   rare      a less obvious word that still makes two everyday compounds
  //   ultra     uses an obscure compound on at least one side
  var RARITY = [
    { id: "common",   label: "Common",     desc: "The intended answer. Most players find this one." },
    { id: "uncommon", label: "Uncommon",   desc: "Another answer that works. An everyday word that fits lots of headers." },
    { id: "rare",     label: "Rare",       desc: "A less obvious word that still makes two everyday compounds." },
    { id: "ultra",    label: "Ultra rare", desc: "A deep cut. At least one side is an unusual compound." }
  ];
  var FLEXIBLE = 8; // a word that pairs with this many headers or more counts as "everyday"
  function rarity(rowH, colH, word, keyWord) {
    var W = norm(word);
    if (W === norm(keyWord)) return "common";
    var ra = index[keyFor(rowH, W)], cb = index[keyFor(colH, W)];
    if (!ra || !cb || !ra.c || !cb.c) return "ultra";
    return (hub[W] || 0) >= FLEXIBLE ? "uncommon" : "rare";
  }

  return {
    build: build, norm: norm, compound: compound, candidates: candidates, analyse: analyse,
    generate: generate, tiers: TIERS, rarity: rarity, rarityTiers: RARITY,
    isCommon: function (header, word) { var e = index[keyFor(header, word)]; return !!(e && e.c); }
  };
})();

if (typeof module !== "undefined") module.exports = OverlapEngine;
