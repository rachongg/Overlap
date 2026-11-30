// Overlap — calendar dates.
//
// One puzzle per day, changing at local midnight. Dates are passed around as ISO strings
// ("2026-11-21") and only turned into Date objects (local midnight) when doing arithmetic.
// Pure: no DOM, no storage. Defines the global OverlapDates (and module.exports in node).

var OverlapDates = (function () {
  "use strict";

  const DAY_MS = 864e5;
  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  const two = (n) => String(n).padStart(2, "0");

  // Date -> "2026-11-21", in local time.
  function toIso(date) { return date.getFullYear() + "-" + two(date.getMonth() + 1) + "-" + two(date.getDate()); }

  // "2026-11-21" -> Date at local midnight.
  function fromIso(iso) { return new Date(iso + "T00:00:00"); }

  function isIso(text) { return typeof text === "string" && ISO.test(text); }

  // addDays("2026-11-30", 1) -> "2026-12-01"
  function addDays(iso, days) {
    const date = fromIso(iso);
    date.setDate(date.getDate() + days);
    return toIso(date);
  }

  // Today at local midnight, as an ISO string. `now` is injectable for tests.
  function today(now) {
    const d = now || new Date();
    return toIso(new Date(d.getFullYear(), d.getMonth(), d.getDate()));
  }

  // Whole days since 1970 for a date; used to rotate through lists by date.
  function dayNumber(iso) { return Math.round(fromIso(iso) / DAY_MS); }

  return { DAY_MS, toIso, fromIso, isIso, addDays, today, dayNumber };
})();

if (typeof module !== "undefined") module.exports = OverlapDates;
