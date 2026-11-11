#!/usr/bin/env node
// Run after any change:  node tools/bundle.js
//
// 1. Stamps each <script src> in index.html with a short hash of that file's contents
//    (words.js?v=1a2b3c4d). GitHub Pages lets browsers cache files for 10 minutes; the
//    stamp changes whenever a file changes, so players always get matching, current files.
// 2. Inlines those scripts into a single shareable file: overlap.html
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const root = path.join(__dirname, "..");
const SCRIPT = /<script src="([\w.-]+\.js)(?:\?v=[\w]+)?"><\/script>/g;

let html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const stamped = html.replace(SCRIPT, (_, f) => {
  const hash = crypto.createHash("sha1").update(fs.readFileSync(path.join(root, f))).digest("hex").slice(0, 8);
  return `<script src="${f}?v=${hash}"></script>`;
});
if (stamped !== html) fs.writeFileSync(path.join(root, "index.html"), stamped);

const bundled = stamped.replace(SCRIPT, (_, f) =>
  "<script>\n" + fs.readFileSync(path.join(root, f), "utf8").replace(/<\/script/gi, "<\\/script") + "\n</script>");
fs.writeFileSync(path.join(root, "overlap.html"), bundled);
console.log("Stamped script versions in index.html; wrote overlap.html (" + Math.round(bundled.length / 1024) + " KB)");
