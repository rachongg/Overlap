// Tests for one game's rules (src/state.js): guesses, hints, attempts, sharing.
// Uses the first hand-written puzzle (2026-11-10, FIRE / HEAD / FOOT × SNOW / BACK / HAND).

const test = require("node:test");
const assert = require("node:assert/strict");
const { engine: E, state: S, handWritten, locked } = require("../tools/load");

const plain = (value) => JSON.parse(JSON.stringify(value));
const PUZZLE = handWritten.find((p) => p.date === "2026-11-10");
const newGame = (saved) => S.create(E, PUZZLE, saved ? plain(saved) : null);

// The answer key, solved in order.
const KEY = PUZZLE.answers.flat();

test("a fresh game has every cell empty and all attempts left", () => {
  const g = newGame();
  assert.equal(g.cellCount(), 9);
  assert.equal(g.solvedCount(), 0);
  assert.equal(g.attemptsLeft(), S.ATTEMPTS);
  assert.equal(g.isOver(), false);
  assert.equal(g.cellName(4), "HEAD × BACK");
});

test("a right word is placed for free, with both compounds", () => {
  const g = newGame();
  const out = g.guess(0, " man ");
  assert.deepEqual(plain(out), { type: "hit", word: "MAN", compounds: ["fireman", "snowman"], over: false });
  assert.equal(g.cell(0).word, "MAN");
  assert.equal(g.attemptsLeft(), S.ATTEMPTS);
});

test("a wrong word uses an attempt and says which header worked", () => {
  const g = newGame();
  const out = g.guess(0, "work"); // firework, not snowwork
  assert.equal(out.type, "miss");
  assert.equal(out.rowWorks, true);
  assert.equal(out.colWorks, false);
  assert.equal(g.attemptsLeft(), S.ATTEMPTS - 1);
  assert.deepEqual(plain(g.progress.history), ["miss"]);
});

test("free outcomes: blank, repeated miss, word already placed", () => {
  const g = newGame();
  assert.equal(g.guess(0, "  ").type, "empty");

  g.guess(0, "cake");
  const left = g.attemptsLeft();
  assert.equal(g.guess(0, "CAKE").type, "retried");
  assert.equal(g.attemptsLeft(), left);

  g.guess(0, "man");
  const used = g.guess(6, "man");
  assert.equal(used.type, "used");
  assert.equal(used.cell, 0);
  assert.equal(g.attemptsLeft(), left);
});

test("a right word that would leave another cell with no answer is refused for free", () => {
  const g = newGame();
  const out = g.guess(0, "ball");        // FIRE × HAND's only bank word is BALL, so it can't go in FIRE × SNOW
  assert.equal(out.type, "stranded");
  assert.equal(out.only, true);
  assert.equal(g.cell(0).word, null);
  assert.equal(g.attemptsLeft(), S.ATTEMPTS);
});

test("only word-bank words count: a word that fits but isn't in the bank is a free bonus word", () => {
  const g = newGame();
  assert.ok(!g.bank.includes("WORK"));
  const out = g.guess(2, "work");        // firework + handwork, but not one of the bank's words
  assert.deepEqual(plain(out), { type: "bonus", word: "WORK", compounds: ["firework", "handwork"], isNew: true, lifeBack: false });
  assert.equal(g.cell(2).word, null);
  assert.equal(g.attemptsLeft(), S.ATTEMPTS);
  assert.deepEqual(plain(g.progress.bonus), ["WORK"]);
  assert.equal(g.guess(8, "work").isNew, false);                 // found again elsewhere: still counted once
  assert.deepEqual(plain(g.progress.bonus), ["WORK"]);
  assert.match(g.shareText("Nov 10").split("\n")[0], / · ✨1$/);
  assert.ok(g.analysis().cells.every((cell) => cell.cands.every((w) => g.bank.includes(w))));
  assert.ok(g.bank.includes("STORM"));   // an extra right answer: FIRE × SNOW can be MAN or STORM
  assert.equal(g.guess(0, "storm").type, "hit");
});

test("solving every cell ends the game as a win", () => {
  const g = newGame();
  KEY.forEach((word, i) => g.guess(i, word));
  assert.equal(g.isOver(), true);
  assert.equal(g.isWon(), true);
  assert.deepEqual(plain(g.result()), { won: true, misses: 0, found: 9, total: 9 });
});

test("running out of attempts ends the game as a loss", () => {
  const g = newGame();
  // Real words from our list that fit neither FIRE nor SNOW, so each one is a miss.
  ["cake", "table", "chair", "spoon", "train", "paper"].forEach((w) => g.guess(0, w));
  assert.equal(g.isOver(), true);
  assert.equal(g.isWon(), false);
  assert.equal(g.guess(0, "man").type, "empty"); // no moves after the end
});

test("taking a word out frees the cell and doesn't count it as a try", () => {
  const g = newGame();
  g.guess(1, "cake");
  g.guess(1, "light");
  assert.equal(g.takeOut(1), "LIGHT");
  assert.equal(g.cell(1).word, null);
  assert.equal(g.cell(1).attempts, 1);
  assert.equal(g.takeOut(1), null);
});

test("hints reveal the key answer a letter at a time, cost an attempt, and never the last one", () => {
  const g = newGame();
  const hint = g.useHint(4);
  assert.deepEqual(plain(hint), { word: "ACHE", shown: 1 });
  assert.equal(S.hintPattern(hint), "A _ _ _");
  assert.equal(g.useHint(4).shown, 2);
  assert.equal(g.useHint(4).shown, 3);
  assert.equal(g.useHint(4), null, "never the whole word");
  assert.equal(g.attemptsLeft(), S.ATTEMPTS - 3);

  const h = newGame();
  ["cake", "table", "chair", "spoon", "train"].forEach((w) => h.guess(0, w));   // 5 misses: one attempt left
  assert.equal(h.canHint(4), false, "can't spend the last attempt");
});

test("arrow-key steps and first-open skip solved cells and wrap around", () => {
  const g = newGame();
  g.guess(1, "light");
  assert.equal(g.firstOpen(1), 2);
  assert.equal(g.firstOpen(8), 8);
  assert.equal(g.step(0, 0, 1), 2);  // right, skipping solved cell 1
  assert.equal(g.step(0, -1, 0), 6); // up wraps to the bottom row
});

test("share text: grid of solved / unsolved and the misses", () => {
  const g = newGame();
  g.guess(0, "cake");
  g.guess(0, "man");
  g.guess(1, "light");
  assert.equal(g.shareText("Nov 10"), [
    "Ooverlapp · Nov 10 — 2/9, 1 miss",
    "🟩🟩⬜", "⬜⬜⬜", "⬜⬜⬜"
  ].join("\n"));
});

test("share text shows the mode after the date when given", () => {
  const g = newGame();
  g.guess(0, "man");
  assert.equal(g.shareText("Nov 10", "Hard").split("\n")[0], "Ooverlapp · Nov 10 · Hard — 1/9, 0 misses");
});

test("progress saved by older versions is upgraded", () => {
  const old = S.freshProgress(PUZZLE);
  delete old.history; delete old.hintsUsed;
  old.guessesUsed = 3; old.missCount = 1;
  const g = newGame(old);
  assert.deepEqual(plain(g.progress.history), ["miss", "hit", "hit"]);
  assert.equal(g.attemptsLeft(), S.ATTEMPTS - 1);
});

test("storage key changes if the puzzle's headers change", () => {
  const key = S.storageKey("2026-11-10", PUZZLE);
  assert.equal(key, "overlap:2026-11-10:FIRE,HEAD,FOOT,SNOW,BACK,HAND");
  const edited = Object.assign({}, PUZZLE, { cols: [{ word: "BALL", dir: "post" }].concat(PUZZLE.cols.slice(1)) });
  assert.notEqual(S.storageKey("2026-11-10", edited), key);
});

test("a square solved after a hint counts as hinted and shares as yellow", () => {
  const g = newGame();
  assert.equal(g.usedHint(0), false);
  g.useHint(0);
  assert.equal(g.guess(0, g.cell(0).hint.word).type, "hit");
  g.guess(1, "light");
  assert.equal(g.usedHint(0), true);
  assert.equal(g.usedHint(1), false);
  assert.equal(g.shareText("Nov 10").split("\n")[1], "🟨🟩⬜");
});

test("the timer counts up, stops when the game is over, and starts at 0 for old saves", () => {
  const g = newGame();
  g.tick(); g.tick();
  assert.equal(g.progress.seconds, 2);
  g.progress.over = true;
  g.tick();
  assert.equal(g.progress.seconds, 2);

  const old = plain(newGame().progress);
  delete old.seconds;
  assert.equal(newGame(old).progress.seconds, 0);
  assert.equal(S.formatTime(0), "0:00");
  assert.equal(S.formatTime(134), "2:14");
  assert.equal(S.formatTime(3725), "1:02:05");
});

test("a word that isn't anywhere in our word list is free: it might be a real word we're missing", () => {
  const g = newGame();
  assert.equal(E.isKnownWord("ZQXW"), false);
  assert.deepEqual(plain(g.guess(0, "zqxw")), { type: "unknown", word: "ZQXW" });
  assert.equal(g.attemptsLeft(), S.ATTEMPTS);
  assert.deepEqual(plain(g.cell(0).misses), []);
  // A word we know (from other compounds) that fits neither header is still a normal miss.
  assert.ok(E.isKnownWord("CAKE"));
  assert.equal(g.guess(0, "cake").type, "miss");
  assert.equal(g.attemptsLeft(), S.ATTEMPTS - 1);
});

test("a rare compound that fits both headers (moonwater) is a free bonus word, not one of today's answers", () => {

  const p = locked.find((x) => x.date === "2026-12-14");   // MOON / MARK / DAY × FALL / HIGH / WAY
  const g = S.create(E, p, null);
  const at = (r, c) => r * 3 + c;
  const water = g.guess(at(0, 0), "water");                 // moonwater + waterfall
  assert.equal(water.type, "bonus");
  const mid = g.guess(at(2, 0), "mid");                     // midday + midfall
  assert.equal(mid.type, "bonus");
  assert.equal(g.attemptsLeft(), S.ATTEMPTS);
  assert.equal(g.guess(at(1, 0), "water").type, "hit");     // still today's answer for MARK × FALL
});

test("Hard mode: a new bonus word gives back one used attempt, never more than were used", () => {
  const p = locked.find((x) => x.date === "2026-12-14");   // MOON / MARK / DAY × FALL / HIGH / WAY
  const g = S.create(E, p, null);
  const at = (r, c) => r * 3 + c;
  assert.equal(g.guess(at(0, 0), "water", { lifeBack: true }).lifeBack, false);   // nothing used yet: no life to give back
  g.guess(at(0, 0), "cake");                                                       // a miss
  g.guess(at(0, 0), "table");                                                      // another miss
  assert.equal(g.attemptsLeft(), S.ATTEMPTS - 2);
  const mid = g.guess(at(2, 0), "mid", { lifeBack: true });                        // DAY × FALL: midday + midfall
  assert.equal(mid.type, "bonus");
  assert.equal(mid.lifeBack, true);
  assert.equal(g.attemptsLeft(), S.ATTEMPTS - 1);
  assert.equal(g.guess(at(2, 0), "mid", { lifeBack: true }).lifeBack, false);      // the same bonus word again: nothing more
  assert.equal(g.attemptsLeft(), S.ATTEMPTS - 1);
});

test("Normal mode: bonus words are free but don't give a life back", () => {
  const p = locked.find((x) => x.date === "2026-12-14");
  const g = S.create(E, p, null);
  g.guess(0, "cake");
  const out = g.guess(0, "water");
  assert.equal(out.type, "bonus");
  assert.equal(out.lifeBack, false);
  assert.equal(g.attemptsLeft(), S.ATTEMPTS - 1);
});

test("a compound missing from our list is looked up, and a dictionary find is a free bonus word", () => {
  const g = newGame();
  // FIRE × SNOW: our list has neither firecake nor snowcake
  assert.deepEqual(plain(g.missingCompounds(0, "cake")), [
    { side: "row", first: "FIRE", second: "CAKE" }, { side: "col", first: "SNOW", second: "CAKE" }]);
  assert.equal(g.missingCompounds(0, "man"), null);   // right answer: nothing to look up
  const out = g.dictionaryBonus(0, "cake", { row: "firecake", col: "snowcake" }, { lifeBack: true });
  assert.equal(out.type, "bonus");
  assert.equal(out.fromDictionary, true);
  assert.deepEqual(plain(out.compounds), ["firecake", "snowcake"]);
  assert.equal(g.attemptsLeft(), S.ATTEMPTS);
  assert.equal(g.cell(0).word, null);
  assert.equal(g.missingCompounds(0, "cake") && g.progress.bonus.includes("CAKE"), true);
});

test("a word we've never seen is free, unless the dictionary checked it: then it uses an attempt", () => {
  const g = newGame();
  assert.equal(g.guess(0, "zzyzx").type, "unknown");
  assert.equal(g.attemptsLeft(), S.ATTEMPTS);
  const out = g.guess(0, "zzyzx", { checked: true });
  assert.equal(out.type, "miss");
  assert.equal(g.attemptsLeft(), S.ATTEMPTS - 1);
  assert.equal(g.guess(0, "zzyzx", { checked: true }).type, "retried");   // the same miss again is free
});
