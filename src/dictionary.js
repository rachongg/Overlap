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

  return { lookUp, pageUrl };
})();
