#!/usr/bin/env node
// Makes sure every word in a day's bank is judged fairly in every square.
//
// For each dated puzzle (data/puzzles.js and data/locked.js), every bank word is paired with every header:
// 24 words x 6 headers = up to 144 compounds a day. Each pair must be either
//   - in data/compounds.csv (any status, banned included: a person decided), or
//   - on the REVIEW remove list in data/words.js, or
//   - in data/not-compounds.txt (looked up and not found in the dictionary).
// A pair that is none of these was never checked: if it's a real compound, a player who tries it would
// be told they're wrong.
//
//   node tools/verify.js
//       Looks up every unchecked pair in Wiktionary (English entries only). Real ones are added to
//       compounds.csv as obscure (source "wiktionary"), so they count as free bonus words and never change
//       a day's answers. The rest go into not-compounds.txt. Then words.js is rebuilt and the banks are
//       checked again, until nothing is left.
//
//   node tools/verify.js --check
//       Offline. Lists the unchecked pairs and fails if there are any (run by npm run check and CI).

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const vm = require("vm");

const root = path.join(__dirname, "..");
const CSV = path.join(root, "data", "compounds.csv");
const NOT = path.join(root, "data", "not-compounds.txt");

// Fresh copies of the engine and puzzles (words.js changes between rounds).
function load() {
  Object.keys(require.cache).forEach((k) => { if (k.startsWith(path.join(root, "tools"))) delete require.cache[k]; });
  return require("./load");
}

function checkedPairs() {
  const done = new Set();
  fs.readFileSync(CSV, "utf8").trim().split(/\r?\n/).slice(1).forEach((line) => {
    const [a, b] = line.split(","); done.add(a + "|" + b);
  });
  const sandbox = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(root, "data", "words.js"), "utf8"), sandbox);
  sandbox.OVERLAP_WORDS.REVIEW.remove.split(/\s+/).filter(Boolean).forEach((p) => done.add(p.replace("+", "|")));
  if (fs.existsSync(NOT)) fs.readFileSync(NOT, "utf8").split(/\r?\n/).forEach((l) => { if (l && l[0] !== "#") done.add(l.trim()); });
  return done;
}

// Every bank-word x header pair that nobody has checked: Map "FIRST|SECOND" -> [dates]
function unchecked() {
  const { engine: E, handWritten, locked } = load();
  const done = checkedPairs(), todo = new Map();
  handWritten.concat(locked).forEach((p) => {
    const headers = p.rows.concat(p.cols);
    E.wordBank(p).forEach((w) => headers.forEach((h) => {
      const key = h.dir === "post" ? w + "|" + h.word : h.word + "|" + w;
      if (done.has(key)) return;
      if (!todo.has(key)) todo.set(key, []);
      todo.get(key).push(p.date);
    }));
  });
  return todo;
}

// Wiktionary: which of these page titles (at most 50) have an English entry?
async function englishEntries(titles) {
  const url = "https://en.wiktionary.org/w/api.php?action=query&format=json&formatversion=2&maxlag=5&prop=categories&cllimit=max" +
    "&clcategories=" + encodeURIComponent("Category:English lemmas|Category:English multiword terms") +
    "&titles=" + encodeURIComponent(titles.join("|"));
  for (let tries = 0; ; tries++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "OverlapWordCheck/1.0 (word game word list check)" } });
      if (res.status === 429 || res.status >= 500) {
        const wait = Math.max(+(res.headers.get("retry-after") || 0), 30) * 1000;
        if (tries >= 8) throw new Error("HTTP " + res.status + ", giving up. Run the tool again later: it picks up where it stopped.");
        process.stdout.write(`\n  Wiktionary asked us to slow down; waiting ${wait / 1000}s\n`);
        await new Promise((r) => setTimeout(r, wait));
        continue;
      }
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (data.error) throw new Error(data.error.info || data.error.code);
      const found = new Set();
      (data.query.pages || []).forEach((pg) => { if (!pg.missing && pg.categories && pg.categories.length) found.add(pg.title); });
      return found;
    } catch (e) {
      if (tries >= 3) throw e;
      await new Promise((r) => setTimeout(r, 5000 * (tries + 1)));
    }
  }
}

// Looks pairs up 25 at a time (closed and open forms: 50 titles) and saves each batch's results
// straight away, so a stopped run picks up where it left off.
async function lookUp(pairs) {
  if (!fs.existsSync(NOT)) fs.writeFileSync(NOT, "# Bank word + header pairs looked up in Wiktionary and not found. Written by tools/verify.js.\n");
  let real = 0, not = 0;
  for (let i = 0; i < pairs.length; i += 25) {
    const batch = pairs.slice(i, i + 25).map((key) => {
      const [a, b] = key.split("|"), x = a.toLowerCase(), y = b.toLowerCase();
      return { key, a, b, closed: x + y, open: x + " " + y };
    });
    const found = await englishEntries([].concat(...batch.map((p) => [p.closed, p.open])));
    const realRows = [], notKeys = [];
    batch.forEach((p) => {
      if (found.has(p.closed)) realRows.push([p.a, p.b, p.closed, "closed"]);
      else if (found.has(p.open)) realRows.push([p.a, p.b, p.open, "open"]);
      else notKeys.push(p.key);
    });
    if (realRows.length) {
      fs.appendFileSync(CSV, realRows.map(([a, b, c, s]) => [a, b, c, s, "obscure", "wiktionary"].join(",")).join("\n") + "\n");
      console.log(`\n  real: ${realRows.map((r) => r[2]).join(", ")}`);
    }
    if (notKeys.length) fs.appendFileSync(NOT, notKeys.join("\n") + "\n");
    real += realRows.length; not += notKeys.length;
    process.stdout.write(`\r  ${Math.min(i + 25, pairs.length)}/${pairs.length} pairs looked up`);
    await new Promise((r) => setTimeout(r, 1500));
  }
  process.stdout.write("\n");
  return { real, not };
}

async function main() {
  if (process.argv.includes("--check")) {
    const todo = unchecked();
    if (!todo.size) { console.log("Every bank word has been checked against every header."); return; }
    const dates = new Set([].concat(...todo.values()));
    console.log(`${todo.size} bank word + header pair(s) were never checked, on ${dates.size} day(s): ` +
      Array.from(todo.keys()).slice(0, 12).map((k) => k.replace("|", "+")).join(" ") + (todo.size > 12 ? " ..." : ""));
    console.log("Run: node tools/verify.js");
    process.exitCode = 1;
    return;
  }

  // A run that stopped part way may have added rows to compounds.csv without rebuilding words.js.
  execFileSync("node", [path.join(__dirname, "words.js")], { stdio: "inherit" });
  let addedTotal = 0;
  for (let round = 1; round <= 10; round++) {
    const todo = unchecked();
    console.log(`Round ${round}: ${todo.size} unchecked pair(s).`);
    if (!todo.size) break;
    const pairs = Array.from(todo.keys()).sort();
    const { real, not } = await lookUp(pairs);
    addedTotal += real;
    console.log(`  ${real} real, ${not} not found.`);
    if (real) execFileSync("node", [path.join(__dirname, "words.js")], { stdio: "inherit" });
  }
  // Keep not-compounds.txt sorted and free of repeats.
  if (fs.existsSync(NOT)) {
    const lines = fs.readFileSync(NOT, "utf8").split(/\r?\n/);
    const head = lines.filter((l) => l.startsWith("#")), body = Array.from(new Set(lines.filter((l) => l && !l.startsWith("#")))).sort();
    fs.writeFileSync(NOT, head.concat(body).join("\n") + "\n");
  }
  console.log(`Done. ${addedTotal} compound(s) added in all.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
