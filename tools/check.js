#!/usr/bin/env node
// Puzzle-writing helper for Overlap.
//
//   node tools/check.js
//       Checks every puzzle in puzzles.js: the answer key is valid, words are distinct,
//       how many full solutions exist, and which cells are traps.
//
//   node tools/check.js explore SUN,FIRE,^BALL  HEAD,BACK,FOOT
//       Prints the candidate words for every cell of a draft grid (rows first, then columns).
//       Prefix a header with ^ to make it a "post" header (cell word comes first: FOOT+BALL).

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const ctx = {};
vm.createContext(ctx);
for (const f of ["words.js", "engine.js", "puzzles.js", "locked.js"]) {
  if (!fs.existsSync(path.join(root, f))) continue;
  vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
}
const E = vm.runInContext("OverlapEngine", ctx);
const WORDS = vm.runInContext("OVERLAP_WORDS", ctx);
const PUZZLES = vm.runInContext("OVERLAP_PUZZLES", ctx)
  .concat(vm.runInContext("typeof OVERLAP_LOCKED !== 'undefined' ? OVERLAP_LOCKED : []", ctx));
E.build(WORDS);

const label = (h) => (h.dir === "post" ? "_" + h.word : h.word + "_");

function explore(rowsArg, colsArg) {
  const parse = (s) => s.split(",").map((w) => w.startsWith("^") ? { word: w.slice(1).toUpperCase(), dir: "post" } : { word: w.toUpperCase(), dir: "pre" });
  const rows = parse(rowsArg), cols = parse(colsArg);
  for (const r of rows) for (const c of cols) {
    const cands = E.candidates(r, c);
    console.log(`${label(r).padEnd(10)} x ${label(c).padEnd(10)} ${cands.length ? cands.join(" ") : "(none)"}`);
  }
}

function checkAll() {
  let bad = 0;
  const quiet = process.argv.includes("--quiet");
  for (const p of PUZZLES) {
    if (quiet) {
      const a = E.analyse(p, 2000);
      if (a.problems.length) { bad++; console.log(`${p.date} ${p.day}: ` + a.problems.join("; ")); }
      continue;
    }
    const a = E.analyse(p);
    const size = `${p.rows.length}x${p.cols.length}`;
    console.log(`\n${p.date || ""} ${p.day} (${size}) — ${a.problems.length ? "PROBLEMS" : "ok"}`);
    a.problems.forEach((x) => console.log("  ✗ " + x));
    console.log(`  full solutions with distinct words: ${a.capped ? ">=" : ""}${a.solutions}`);
    a.cells.forEach((c) => {
      const tag = `${label(p.rows[c.r])} x ${label(p.cols[c.c])}`;
      console.log(`  ${tag.padEnd(22)} ${String(c.cands.length).padStart(2)} options  key=${c.answer}  [${c.cands.join(" ")}]`);
    });
    const trapCells = new Set(a.traps.map((t) => t.r + "," + t.c));
    console.log(`  trap cells: ${trapCells.size}  ${a.traps.map((t) => `${t.word}@${p.rows[t.r].word}/${p.cols[t.c].word}`).join(", ")}`);
    if (a.problems.length) bad++;
  }
  console.log(bad ? `\n${bad} puzzle(s) need fixing.` : `\nAll ${PUZZLES.length} puzzles valid.`);
  process.exitCode = bad ? 1 : 0;
}

// node tools/check.js generate 2026-11-16 14   -> preview generated puzzles for 14 days
function generateDays(start, days) {
  const d0 = new Date((start || new Date().toISOString().slice(0, 10)) + "T12:00:00");
  for (let i = 0; i < (+days || 7); i++) {
    const d = new Date(d0); d.setDate(d0.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    const t = Date.now();
    const p = E.generate(iso);
    const ms = Date.now() - t;
    if (!p) { console.log(`\n${iso}  FAILED to generate`); continue; }
    const a = E.analyse(p, 2000);
    console.log(`\n${iso} ${p.day} "${p.title}"  ${p.onTarget ? "on target" : "OFF TARGET (fallback)"}  solutions=${a.capped ? ">=" : ""}${a.solutions} forced=${a.forced} trapCells=${a.trapCells}  ${ms}ms`);
    const w = 12;
    console.log("  " + "".padEnd(w) + p.cols.map((c) => label(c).padEnd(w)).join(""));
    p.rows.forEach((r, ri) => console.log("  " + label(r).padEnd(w) + p.answers[ri].map((x) => x.padEnd(w)).join("")));
  }
}

if (process.argv[2] === "generate") generateDays(process.argv[3], process.argv[4]);
else if (process.argv[2] === "explore") explore(process.argv[3], process.argv[4]);
else checkAll();
