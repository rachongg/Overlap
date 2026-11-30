// Overlap — dictionary definitions from Wiktionary, to show answers are real words.
//
// Fetched only when the player asks (📖 Define after the game), cached for the session.
// Only the compound itself is sent. Defines the global OverlapDictionary.

var OverlapDictionary = (function () {
  "use strict";

  const API = "https://en.wiktionary.org/api/rest_v1/page/definition/";
  const PAGE = "https://en.wiktionary.org/wiki/";
  const SENSES_SHOWN = 2;

  const slug = (term) => encodeURIComponent(term.replace(/ /g, "_"));
  const cache = new Map();

  function plainText(html) { return new DOMParser().parseFromString(html || "", "text/html").body.textContent.trim(); }

  // Resolves to one of:
  //   { senses: [{ pos, text }], via? }   found (via: followed an "Alternative spelling of …")
  //   null                                no entry
  //   { error: true }                     busy or offline; not cached, so the next call retries
  function lookUp(term) {
    if (cache.has(term)) return cache.get(term);
    const request = (async () => {
      const res = await fetch(API + slug(term));
      if (res.status === 404) return null;
      if (!res.ok) throw new Error("dictionary " + res.status);
      const data = await res.json();
      const senses = [];
      (data.en || []).forEach((entry) => (entry.definitions || []).forEach((d) => {
        const text = plainText(d.definition);
        if (text) senses.push({ pos: entry.partOfSpeech || "", text });
      }));
      if (!senses.length) return null;
      // "Alternative spelling of snow line." -> show snow line's entry instead.
      const alt = senses[0].text.match(/^Alternative (?:spelling|form|letter-case form) of (.+?)\.?$/i);
      if (alt && alt[1].toLowerCase() !== term) {
        const target = await lookUp(alt[1].toLowerCase());
        if (target && !target.error) return Object.assign({}, target, { via: alt[1] });
      }
      return { senses: senses.slice(0, SENSES_SHOWN) };
    })().catch(() => {
      cache.delete(term);
      return { error: true };
    });
    cache.set(term, request);
    return request;
  }

  function pageUrl(term) { return PAGE + slug(term); }

  return { lookUp, pageUrl };
})();
