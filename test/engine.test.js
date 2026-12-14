// Tests for the game rules (src/engine.js) and the puzzle data (data/).
// Run with: npm test   (uses node's built-in test runner, no dependencies)

const test = require("node:test");
const assert = require("node:assert/strict");
const { engine: E, handWritten, locked } = require("../tools/load");

// The engine runs in a vm sandbox (see tools/load.js), so its arrays and objects come from a
// different realm. Copy them into plain data before strict comparisons.
const plain = (value) => JSON.parse(JSON.stringify(value));

const pre = (word) => ({ word, dir: "pre" });
const post = (word) => ({ word, dir: "post" });

function isoDaysFrom(start, days) {
  const d = new Date(start + "T12:00:00");
  d.setDate(d.getDate() + days);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

test("norm keeps letters only, upper case", () => {
  assert.equal(E.norm(" sun-Light! "), "SUNLIGHT");
  assert.equal(E.norm(null), "");
});

test("compound joins a header and a word in the header's direction", () => {
  assert.equal(E.compound(pre("FIRE"), "light"), "firelight");
  assert.equal(E.compound(post("BALL"), "foot"), "football");
  assert.equal(E.compound(pre("FIRE"), "zzz"), null);
});

test("candidates are the words that fit both headers", () => {
  assert.ok(E.candidates(pre("FIRE"), pre("SUN")).includes("LIGHT"));
  assert.deepEqual(plain(E.candidates(pre("FIRE"), pre("ZZZ"))), []);
});

test("analyse flags a broken answer key", () => {
  const broken = { rows: [pre("FIRE")], cols: [pre("SUN")], answers: [["ZZZ"]] };
  const a = E.analyse(broken, 100);
  assert.ok(a.problems.length > 0);
});

test("every dated puzzle (hand-written and locked) is valid", () => {
  const all = handWritten.concat(locked);
  assert.ok(all.length > 0);
  for (const p of all) {
    const a = E.analyse(p, 2000);
    assert.deepEqual(plain(a.problems), [], `${p.date} has problems`);
  }
});

test("no date has two puzzles", () => {
  const dates = handWritten.concat(locked).map((p) => p.date);
  assert.equal(new Set(dates).size, dates.length);
});

test("the generator gives every player the same grid for a date", () => {
  for (const date of ["2027-03-01", "2027-07-15"]) {
    assert.deepEqual(plain(E.generate(date)), plain(E.generate(date)));
  }
  assert.notDeepEqual(plain(E.generate("2027-03-01").answers), plain(E.generate("2027-03-02").answers));
});

test("generated grids for the next 30 days are valid 3×3 puzzles", () => {
  const today = new Date().toISOString().slice(0, 10);
  for (let i = 0; i < 30; i++) {
    const date = isoDaysFrom(today, i);
    const p = E.generate(date);
    assert.ok(p, `${date} failed to generate`);
    assert.equal(p.rows.length, 3);
    assert.equal(p.cols.length, 3);
    assert.deepEqual(plain(E.analyse(p, 2000).problems), [], `${date} has problems`);
  }
});

test("the word bank holds the answers, extra right answers and near-misses, the same each time", () => {
  for (const p of locked.slice(-10)) {
    const bank = plain(E.wordBank(p)), again = plain(E.wordBank(p));
    const answers = p.answers.flat();
    assert.deepEqual(bank, again);
    assert.equal(new Set(bank).size, bank.length, p.date + " bank repeats a word");
    answers.forEach((w) => assert.ok(bank.includes(w), p.date + " bank is missing " + w));
    assert.equal(bank.length, 24, p.date + " bank size " + bank.length);
    const accepted = new Set();
    p.rows.forEach((r) => p.cols.forEach((c) => E.candidates(r, c).forEach((w) => accepted.add(w))));
    const extras = bank.filter((w) => !answers.includes(w) && accepted.has(w));
    assert.ok(extras.length <= 6, p.date + " too many extra answers");
    const decoys = bank.filter((w) => !accepted.has(w));
    assert.equal(answers.length + extras.length + decoys.length, bank.length);
  }
});
