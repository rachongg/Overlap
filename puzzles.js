// Overlap — hand-written puzzles for specific dates. Any date without one is generated.
// Check with: node tools/check.js
// dir "pre":  header comes first  (SUN + LIGHT)
// dir "post": header comes second (FOOT + BALL)
var OVERLAP_PUZZLES = [
  {
    date: "2026-11-10", day: "Mon", title: "Warm-up",
    note: "Common headers. Every header comes before the word you write.",
    rows: [{ word: "FIRE", dir: "pre" }, { word: "HEAD", dir: "pre" }, { word: "FOOT", dir: "pre" }],
    cols: [{ word: "SUN", dir: "pre" }, { word: "BACK", dir: "pre" }, { word: "HAND", dir: "pre" }],
    answers: [
      ["LIGHT", "WATER", "BALL"],
      ["DRESS", "ACHE", "STAND"],
      ["BATH", "REST", "HOLD"]
    ]
  },
  {
    date: "2026-11-11", day: "Wed", title: "Weather Report",
    note: "Trap cells. The obvious answer is often needed somewhere else.",
    rows: [{ word: "SEA", dir: "pre" }, { word: "SNOW", dir: "pre" }, { word: "RAIN", dir: "pre" }],
    cols: [{ word: "WATER", dir: "pre" }, { word: "AIR", dir: "pre" }, { word: "STAR", dir: "pre" }],
    answers: [
      ["FRONT", "PORT", "FISH"],
      ["LINE", "FIELD", "BOARD"],
      ["PROOF", "DROP", "FALL"]
    ]
  },
  {
    date: "2026-11-13", day: "Fri", title: "Flipped",
    note: "Headers come after the word you write: ___BALL, ___MAN.",
    rows: [{ word: "BALL", dir: "post" }, { word: "LIGHT", dir: "post" }, { word: "HOUSE", dir: "post" }],
    cols: [{ word: "BOARD", dir: "post" }, { word: "MAN", dir: "post" }, { word: "FLY", dir: "post" }],
    answers: [
      ["SNOW", "FOOT", "BUTTER"],
      ["HEAD", "FIRE", "BLACK"],
      ["WHITE", "ICE", "GREEN"]
    ]
  },
  {
    date: "2026-11-15", day: "Sun", title: "The Big One",
    note: "A 4×4 grid. Start with the cells that have only one answer.",
    rows: [{ word: "FIRE", dir: "pre" }, { word: "HEAD", dir: "pre" }, { word: "FOOT", dir: "pre" }, { word: "SNOW", dir: "pre" }],
    cols: [{ word: "SUN", dir: "pre" }, { word: "BACK", dir: "pre" }, { word: "HAND", dir: "pre" }, { word: "WATER", dir: "pre" }],
    answers: [
      ["LIGHT", "WATER", "WORK", "PROOF"],
      ["DRESS", "ACHE", "STAND", "WAY"],
      ["BATH", "REST", "HOLD", "FALL"],
      ["SUIT", "BOARD", "BALL", "LINE"]
    ]
  }
];
