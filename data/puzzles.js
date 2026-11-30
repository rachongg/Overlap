// Overlap — hand-written puzzles for specific dates. Any date without one is generated.
// Check with: node tools/check.js
// dir "pre":  header comes first  (SUN + LIGHT)
// dir "post": header comes second (FOOT + BALL)
var OVERLAP_PUZZLES = [
  {
    date: "2026-11-10", day: "Mon", title: "Warm-up",
    note: "Common headers. Every header comes before the word you write.",
    rows: [{ word: "FIRE", dir: "pre" }, { word: "HEAD", dir: "pre" }, { word: "FOOT", dir: "pre" }],
    cols: [{ word: "SNOW", dir: "pre" }, { word: "BACK", dir: "pre" }, { word: "HAND", dir: "pre" }],
    answers: [
      ["MAN", "LIGHT", "BALL"],
      ["BOARD", "ACHE", "STAND"],
      ["FALL", "REST", "HOLD"]
    ]
  },
  {
    date: "2026-11-11", day: "Wed", title: "Weather Report",
    note: "",
    rows: [{ word: "SEA", dir: "pre" }, { word: "SNOW", dir: "pre" }, { word: "RAIN", dir: "pre" }],
    cols: [{ word: "WATER", dir: "pre" }, { word: "AIR", dir: "pre" }, { word: "FOOT", dir: "pre" }],
    answers: [
      ["FRONT", "PORT", "BOARD"],
      ["LINE", "FIELD", "BALL"],
      ["PROOF", "DROP", "FALL"]
    ]
  }
];
