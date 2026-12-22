// Overlap — browser storage.
//
// Everything saved lives in this browser only (localStorage). Every access is wrapped so a
// private window or blocked storage just starts fresh instead of breaking the page.
// Defines the global OverlapStorage. See docs/ARCHITECTURE.md for what each key holds.

var OverlapStorage = (function () {
  "use strict";

  const KEYS = {
    theme: "overlap:theme",       // "dark" | "light" — read by the inline script in index.html, so stored unquoted
    stats: "overlap:stats",
    admin: "overlap:admin",
    seenHelp: "overlap:seenHelp",
    guessedOnce: "overlap:guessedOnce",  // set after the first guess: the "Type your word" tip stops showing
    bankFolded: "overlap:bankFolded",    // computer: the word bank column is collapsed
    mode: "overlap:mode",                // "easy" (shown to players as Normal: word bank shown, the default) or "hard" (no word bank)
    nudged: "overlap:nudged",            // the date the "keep your streak going" toast last showed
    miniAccess: "overlap:miniAccess"     // true once this browser opened the mini test link (then plain ?mini works)
  };

  function store() {
    try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (e) { return null; }
  }

  // JSON values
  function load(key, fallback) {
    try { const value = store().getItem(key); return value ? JSON.parse(value) : fallback; } catch (e) { return fallback; }
  }
  function save(key, value) { try { store().setItem(key, JSON.stringify(value)); } catch (e) {} }
  function forget(key) { try { store().removeItem(key); } catch (e) {} }

  // Raw strings (for values read outside this file, like the theme)
  function saveRaw(key, value) { try { store().setItem(key, value); } catch (e) {} }

  return { KEYS, load, save, forget, saveRaw };
})();

if (typeof module !== "undefined") module.exports = OverlapStorage;
