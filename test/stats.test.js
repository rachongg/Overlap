// Tests for dates, stats and streaks, and daily titles (src/dates.js, src/stats.js, src/titles.js).

const test = require("node:test");
const assert = require("node:assert/strict");
const { dates: D, stats: Stats, titles: T, engine: E, handWritten } = require("../tools/load");

const plain = (value) => JSON.parse(JSON.stringify(value));
const nine = () => 9;
const win = { won: true, misses: 0, found: 9, total: 9 };
const loss = { won: false, misses: 6, found: 4, total: 9 };

function statsFor(results) {
  const s = Stats.empty();
  Object.entries(results).forEach(([iso, r]) => Stats.record(s, iso, r));
  return s;
}

test("dates: ISO round trip, month ends, leap years", () => {
  assert.equal(D.toIso(D.fromIso("2026-11-21")), "2026-11-21");
  assert.equal(D.addDays("2026-11-30", 1), "2026-12-01");
  assert.equal(D.addDays("2028-03-01", -1), "2028-02-29");
  assert.equal(D.today(new Date(2026, 10, 30, 23, 59)), "2026-11-30");
  assert.equal(D.isIso("2026-1-1"), false);
});

test("stats: a day is recorded once", () => {
  const s = Stats.empty();
  assert.equal(Stats.record(s, "2026-11-20", win), true);
  assert.equal(Stats.record(s, "2026-11-20", loss), false);
  assert.equal(s.days["2026-11-20"].won, true);
});

test("stats: streaks count consecutive wins, a loss or a gap resets", () => {
  const s = statsFor({
    "2026-11-01": win, "2026-11-02": win, "2026-11-03": win, // best: 3
    "2026-11-04": loss,
    "2026-11-06": win,                                      // gap on the 5th
    "2026-11-07": win
  });
  const sum = Stats.summarize(s, "2026-11-07", nine);
  assert.equal(sum.played, 6);
  assert.equal(sum.winPercent, 83);
  assert.equal(sum.bestStreak, 3);
  assert.equal(sum.currentStreak, 2);
});

test("stats: today unplayed still shows yesterday's streak", () => {
  const s = statsFor({ "2026-11-06": win, "2026-11-07": win });
  assert.equal(Stats.summarize(s, "2026-11-08", nine).currentStreak, 2);
  assert.equal(Stats.summarize(s, "2026-11-09", nine).currentStreak, 0);
});

test("stats: streaks survive a daylight-saving change", () => {
  // Clocks change on these dates in the US and EU; the days are 23 or 25 hours long.
  const s = statsFor({ "2026-03-07": win, "2026-03-08": win, "2026-03-28": win, "2026-03-29": win, "2026-03-30": win,
                       "2026-10-31": win, "2026-11-01": win, "2026-11-02": win });
  assert.equal(Stats.summarize(s, "2026-11-02", nine).bestStreak, 3);
});

test("stats: words-found bars, best results first, old saves without counts", () => {
  const s = statsFor({ "2026-11-01": win, "2026-11-02": loss, "2026-11-03": { won: true, misses: 1, found: 16, total: 16 } });
  s.days["2026-10-01"] = { won: true, misses: 0 };  // saved before `found` existed: a win means all found
  s.days["2026-10-02"] = { won: false, misses: 6 }; // an old loss: unknown, left out of the chart
  const sum = Stats.summarize(s, "2026-11-03", nine);
  assert.deepEqual(plain(sum.bars), [
    { label: "16/16", count: 1 }, { label: "9/9", count: 2 }, { label: "4/9", count: 1 }
  ]);
  assert.equal(sum.todayLabel, "16/16");
});

test("stats: an empty history still shows the 9/9 row", () => {
  const sum = Stats.summarize(Stats.empty(), "2026-11-03", nine);
  assert.deepEqual(plain(sum.bars), [{ label: "9/9", count: 0 }]);
  assert.equal(sum.played, 0);
  assert.equal(sum.todayLabel, null);
});

test("titles: hand-written puzzles keep their title", () => {
  const p = handWritten[0];
  assert.equal(T.titleFor(p, p.date), p.title);
});

test("titles: generated days get a title that gives nothing away", () => {
  for (let k = 0; k < 30; k++) {
    const iso = D.addDays("2027-01-01", k);
    const p = E.generate(iso);
    const title = T.titleFor(p, iso);
    assert.ok(T.TITLES.includes(title));
    const used = new Set(p.rows.concat(p.cols).map((h) => h.word).concat(p.answers.flat()));
    title.toUpperCase().split(/[^A-Z]+/).forEach((w) => assert.ok(!used.has(w), `${iso}: "${title}" uses ${w}`));
  }
});

test("stats can be split by mode; days saved before modes count as easy", () => {
  const nine = () => 9;
  const s = Stats.empty();
  Stats.record(s, "2026-11-01", { won: true, misses: 0, found: 9, total: 9 });
  Stats.record(s, "2026-11-02", { won: true, misses: 1, found: 9, total: 9, mode: "hard" });
  Stats.record(s, "2026-11-03", { won: false, misses: 6, found: 4, total: 9, mode: "hard" });
  assert.equal(Stats.summarize(s, "2026-11-03", nine).played, 3);
  assert.equal(Stats.summarize(s, "2026-11-03", nine, "easy").played, 1);
  const hard = Stats.summarize(s, "2026-11-03", nine, "hard");
  assert.equal(hard.played, 2);
  assert.equal(hard.winPercent, 50);
});
