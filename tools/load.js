// Shared by the tools: loads the game's word list, engine and puzzles into node.
// These are the same files the browser loads, so the tools always agree with the game.
//
//   const { engine, handWritten, locked } = require("./load");

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");

// The game files are plain browser scripts that each define one global, so run them
// together in a sandbox and read the globals back out.
const sandbox = vm.createContext({});
// Only the files with no DOM code: data, the engine and the model (not storage, dictionary or game.js).
const FILES = ["data/words.js", "src/engine.js", "data/puzzles.js", "data/locked.js",
               "src/dates.js", "src/state.js", "src/stats.js", "src/titles.js"];
for (const file of FILES) {
  const full = path.join(root, file);
  if (fs.existsSync(full)) vm.runInContext(fs.readFileSync(full, "utf8"), sandbox, { filename: file });
}

const engine = sandbox.OverlapEngine;
const index = engine.build(sandbox.OVERLAP_WORDS);

module.exports = {
  root,                                         // the project folder
  engine,                                       // OverlapEngine, with the word list already built
  index,                                        // every compound: "SUN|LIGHT" -> { display, common }
  handWritten: sandbox.OVERLAP_PUZZLES || [],   // data/puzzles.js
  locked: sandbox.OVERLAP_LOCKED || [],         // data/locked.js (empty if it doesn't exist yet)
  dates: sandbox.OverlapDates,                  // src/dates.js
  state: sandbox.OverlapState,                  // src/state.js
  stats: sandbox.OverlapStats,                  // src/stats.js
  titles: sandbox.OverlapTitles                 // src/titles.js
};
