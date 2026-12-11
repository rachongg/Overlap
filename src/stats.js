// Overlap — stats and streaks.
//
// Only the real day's puzzle counts (not previews of other dates). Saved as
//   { days: { "2026-11-21": { won, misses, found, total, mode } } }   mode: "easy" | "hard" (older days have none: easy)
// Pure: the page loads and saves the object; this file only reads and updates it.
// Defines the global OverlapStats (and module.exports in node). Needs OverlapDates.

var OverlapStats = (function () {
  "use strict";

  const Dates = typeof OverlapDates !== "undefined" ? OverlapDates : require("./dates");

  function empty() { return { days: {} }; }

  // Adds a day's result. Returns true if it was new (a day is only ever recorded once).
  function record(stats, iso, result) {
    if (stats.days[iso]) return false;
    stats.days[iso] = { won: result.won, misses: result.misses, found: result.found, total: result.total };
    if (result.mode) stats.days[iso].mode = result.mode;
    return true;
  }

  // "9/9", "7/9"... for one day. Days saved before `found` existed only know won/lost:
  // a win means every word was found (gridSize(iso) says how many), an old loss is unknown.
  function foundLabel(iso, day, gridSize) {
    if (day.found != null) return day.found + "/" + day.total;
    if (!day.won) return null;
    const total = gridSize(iso);
    return total + "/" + total;
  }

  const modeOf = (day) => day.mode || "easy";

  // Everything the stats panel shows. gridSize(iso) -> number of cells in that day's puzzle.
  // mode "easy" or "hard" counts only the days played in that mode; leave it out for all days.
  function summarize(stats, todayIso, gridSize, mode) {
    const days = {};
    Object.keys(stats.days).forEach((iso) => { if (!mode || modeOf(stats.days[iso]) === mode) days[iso] = stats.days[iso]; });
    const dates = Object.keys(days).sort();
    const bars = {};
    let wins = 0, bestStreak = 0, streak = 0, previous = null;
    dates.forEach((iso) => {
      const day = days[iso];
      if (day.won) wins++;
      const label = foundLabel(iso, day, gridSize);
      if (label) bars[label] = (bars[label] || 0) + 1;
      const dayAfterPrevious = previous && Dates.addDays(previous, 1) === iso;
      streak = day.won ? (dayAfterPrevious && streak > 0 ? streak + 1 : 1) : 0;
      if (streak > bestStreak) bestStreak = streak;
      previous = iso;
    });
    if (!bars["9/9"]) bars["9/9"] = 0; // always show the full-grid row

    // Current streak: wins in a row ending today, or yesterday if today isn't played yet.
    let currentStreak = 0;
    let cursor = days[todayIso] ? todayIso : Dates.addDays(todayIso, -1);
    while (days[cursor] && days[cursor].won) { currentStreak++; cursor = Dates.addDays(cursor, -1); }

    // Best results first: by share of the grid found, then by size (16/16 above 9/9).
    const order = Object.keys(bars).sort((a, b) => {
      const [fa, ta] = a.split("/").map(Number), [fb, tb] = b.split("/").map(Number);
      return fb / tb - fa / ta || tb - ta;
    });

    return {
      played: dates.length,
      winPercent: dates.length ? Math.round(wins / dates.length * 100) : 0,
      currentStreak, bestStreak,
      bars: order.map((label) => ({ label, count: bars[label] })),
      todayLabel: days[todayIso] ? foundLabel(todayIso, days[todayIso], gridSize) : null
    };
  }

  return { empty, record, summarize };
})();

if (typeof module !== "undefined") module.exports = OverlapStats;
