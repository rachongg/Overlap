// Overlap — dictionary definitions from Wiktionary, to show answers are real words.
//
// Definitions are fetched only when the player asks (📖 Define after the game), cached for the session.
// realCompounds() checks a guess our word list doesn't know (see game.js). Only the words themselves are sent. Defines the global OverlapDictionary.

var OverlapDictionary = (function () {
  "use strict";

  const API = "https://en.wiktionary.org/api/rest_v1/page/definition/";
  const PAGE = "https://en.wiktionary.org/wiki/";
  const SENSES_SHOWN = 2;

  const slug = (term) => encodeURIComponent(term.replace(/ /g, "_"));
  const cache = new Map();

  // A definition's text, without its nested sub-senses (those come through as their own entries).
  function plainText(html) {
    const body = new DOMParser().parseFromString(html || "", "text/html").body;
    body.querySelectorAll("ol, ul").forEach((list) => list.remove());
    return body.textContent.trim();
  }

  // Resolves to one of:
  //   { senses: [{ pos, text }], via?, pluralOf?, partOf? }   found (followed an "Alternative spelling of …" or "plural of …",
  //                                                    or, for a two-word compound with no page, its last word)
  //   null                                no entry
  //   { error: true }                     busy or offline; not cached, so the next call retries
  // `last` (optional) is the compound's last part, used when the compound has no page: "board" for "footboard".
  function lookUp(term, last) {
    if (cache.has(term)) return cache.get(term);
    const request = (async () => {
      const res = await fetch(API + slug(term));
      if (res.status === 404) return (await singularOf(term)) || lastWordOf(term, last);
      if (!res.ok) throw new Error("dictionary " + res.status);
      const data = await res.json();
      const senses = [];
      (data.en || []).forEach((entry) => (entry.definitions || []).forEach((d) => {
        const text = plainText(d.definition);
        if (text && !senses.some((x) => x.text === text)) senses.push({ pos: entry.partOfSpeech || "", text });
      }));
      if (!senses.length) return null;
      // "Alternative spelling of snow line." or "plural of moon boot" -> show that word's entry instead.
      const alt = senses[0].text.match(/^Alternative (?:spelling|form|letter-case form) of (.+?)\.?$/i);
      const plural = senses[0].text.match(/^plural of (.+?)\.?$/i);
      const to = alt || plural;
      if (to && to[1].toLowerCase() !== term) {
        const target = await lookUp(to[1].toLowerCase());
        if (target && !target.error) return Object.assign({}, target, plural ? { pluralOf: to[1] } : { via: to[1] });
      }
      return { senses: senses.slice(0, SENSES_SHOWN) };
    })().catch(() => {
      cache.delete(term);
      return { error: true };
    });
    cache.set(term, request);
    return request;
  }

  // No page for a plural like "snow boots"? Try the singular, "snow boot" (or "berries" -> "berry").
  async function singularOf(term) {
    const one = /ies$/.test(term) ? term.slice(0, -3) + "y" : /[^s]s$/.test(term) ? term.slice(0, -1) : null;
    if (!one) return null;
    const entry = await lookUp(one);
    // Only a real entry for the singular; if it fell back to its last part, let the plural do that itself.
    return entry && !entry.error && !entry.partOf ? Object.assign({}, entry, { pluralOf: one }) : null;
  }

  // Still nothing for a compound like "snow boots"? Define its last part ("boot") and say so.
  async function lastWordOf(term, last) {
    last = (last || term.split(" ").pop()).toLowerCase();
    if (last === term) return null;
    const entry = await lookUp(last);
    return entry && !entry.error ? Object.assign({}, entry, { pluralOf: null, via: null, partOf: entry.pluralOf || last }) : null;
  }

  function pageUrl(term) { return PAGE + slug(term); }

  // --- Is this a real compound? ---
  // When a guess would be a miss only because our word list lacks a compound, the game asks Wiktionary first
  // (English entries only, including plurals and other forms like "raincoats"). Sends just the two words, joined both ways ("smokeshop", "smoke shop").
  // Resolves to { "row": "smoke shop", ... } with every pair found, or null if any isn't there, or if the
  // dictionary is slow or offline (then the guess counts as a normal miss).
  const QUERY = "https://en.wiktionary.org/w/api.php?action=query&format=json&formatversion=2&origin=*" +
    "&prop=categories&cllimit=max&clcategories=" + encodeURIComponent("Category:English lemmas|Category:English non-lemma forms|Category:English multiword terms");
  const CHECK_MS = 2500;
  const real = new Map(); // "smoke|shop" -> Promise of the compound's spelling, or null
  function realCompound(first, second) {
    const a = first.toLowerCase(), b = second.toLowerCase(), key = a + "|" + b;
    if (real.has(key)) return real.get(key);
    const closed = a + b, open = a + " " + b;
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), CHECK_MS);
    const request = fetch(QUERY + "&titles=" + encodeURIComponent(closed + "|" + open), { signal: stop.signal })
      .then((res) => { if (!res.ok) throw new Error("dictionary " + res.status); return res.json(); })
      .then((data) => {
        const found = new Set((data.query.pages || []).filter((p) => !p.missing && p.categories && p.categories.length).map((p) => p.title));
        return found.has(closed) ? closed : found.has(open) ? open : null;
      })
      .catch(() => { real.delete(key); return undefined; })   // couldn't tell: not cached, so a retry asks again
      .finally(() => clearTimeout(timer));
    real.set(key, request);
    return request;
  }
  // pairs: [{ side, first, second }] from game.missingCompounds(). Resolves to one of:
  //   { found: { row: "smoke shop", ... } }   every pair is a real compound
  //   { missing: ["horsetable"] }             the dictionary has no entry for these pairs
  //   { error: true }                         slow or offline: we couldn't tell
  async function realCompounds(pairs) {
    const spellings = await Promise.all(pairs.map((p) => realCompound(p.first, p.second)));
    const missing = pairs.filter((p, i) => spellings[i] === null).map((p) => (p.first + p.second).toLowerCase());
    if (missing.length) return { missing };
    if (spellings.some((s) => !s)) return { error: true };
    const found = {};
    pairs.forEach((p, i) => { found[p.side] = spellings[i]; });
    return { found };
  }

  return { lookUp, pageUrl, realCompounds };
})();
