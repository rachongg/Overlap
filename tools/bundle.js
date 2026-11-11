#!/usr/bin/env node
// Inlines words.js, engine.js and puzzles.js into a single shareable file: overlap.html
//   node tools/bundle.js
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
let html = fs.readFileSync(path.join(root, "index.html"), "utf8");
html = html.replace(/<script src="([\w.-]+\.js)"><\/script>/g, (_, f) =>
  "<script>\n" + fs.readFileSync(path.join(root, f), "utf8").replace(/<\/script/gi, "<\\/script") + "\n</script>");
fs.writeFileSync(path.join(root, "overlap.html"), html);
console.log("Wrote overlap.html (" + Math.round(html.length / 1024) + " KB)");
