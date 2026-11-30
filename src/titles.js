// Overlap — daily puzzle titles.
//
// Hand-written puzzles keep their own title. Every other day gets a word-play title picked by
// date, skipping any title that uses one of that day's headers or answers (so it can't give
// anything away). Defines the global OverlapTitles (and module.exports in node). Needs OverlapDates.

var OverlapTitles = (function () {
  "use strict";

  const Dates = typeof OverlapDates !== "undefined" ? OverlapDates : require("./dates");

  const TITLES = [
    "Common Ground", "Double Take", "Fair Share", "Crossroads", "Middle Ground", "Two-Way Street",
    "Mix and Match", "Halfway House", "Meeting Point", "Common Thread", "Pair Up", "Odd Couple",
    "Shared Space", "Back to Back", "Side by Side", "Hand in Hand", "Two of a Kind", "Doubleheader",
    "Tag Team", "Word Play", "Mash-Up", "Missing Link", "Joint Venture", "In Between", "Bridge the Gap",
    "Close Quarters", "Crossover", "Second Nature", "Patchwork", "Building Blocks", "Puzzle Pieces",
    "Common Cause", "Mutual Friends", "Plus One", "Best of Both", "Both Ways", "Team Effort",
    "Perfect Match", "Better Half", "Common Denominator", "Join the Dots", "Word Ladder", "Linked Up",
    "Tie the Knot", "Double Duty", "Meet in the Middle", "Kindred Spirits", "Partners in Rhyme",
    "Crisscross", "Fill the Gap", "Brain Teaser", "Two by Two", "Common Knowledge", "All Together"
  ];

  // Step through the list 7 at a time (7 and the list length share no factor), so every title
  // comes up once before any repeats. Skip forward past titles that would give something away.
  const STRIDE = 7;

  function titleFor(puzzle, iso) {
    if (!puzzle.generated && puzzle.title) return puzzle.title;
    const used = new Set(puzzle.rows.concat(puzzle.cols).map((h) => h.word).concat(puzzle.answers.flat()));
    const fits = (title) => !title.toUpperCase().split(/[^A-Z]+/).some((w) => used.has(w));
    const n = TITLES.length, day = Dates.dayNumber(iso);
    for (let k = 0; k < n; k++) {
      const title = TITLES[((day + k) * STRIDE) % n];
      if (fits(title)) return title;
    }
    return TITLES[(day * STRIDE) % n];
  }

  return { TITLES, titleFor };
})();

if (typeof module !== "undefined") module.exports = OverlapTitles;
