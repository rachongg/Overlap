#!/usr/bin/env node
// Run after any change:  npm run build   (or: node tools/bundle.js)
//
// 1. Stamps each script and stylesheet link in index.html with a short hash of that file's
//    contents (data/words.js?v=1a2b3c4d). GitHub Pages lets browsers cache files for 10 minutes; the
//    stamp changes whenever a file changes, so players always get matching, current files.
// 2. Inlines those files (and images from assets/) into a single shareable file: overlap.html
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const root = path.join(__dirname, "..");

const SCRIPT = /<script src="([\w./-]+\.js)(?:\?v=\w+)?"><\/script>/g;
const STYLESHEET = /<link rel="stylesheet" href="([\w./-]+\.css)(?:\?v=\w+)?">/g;
const IMAGE = /src="(assets\/[\w./-]+\.(svg|webp|png|jpg))"/g;   // images, inlined so overlap.html works on its own
const TYPES = { svg: "image/svg+xml", webp: "image/webp", png: "image/png", jpg: "image/jpeg" };

const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const stamp = (file) => file + "?v=" + crypto.createHash("sha1").update(fs.readFileSync(path.join(root, file))).digest("hex").slice(0, 8);

// 1. Version stamps
const html = read("index.html");
const stamped = html
  .replace(SCRIPT, (_, file) => `<script src="${stamp(file)}"></script>`)
  .replace(STYLESHEET, (_, file) => `<link rel="stylesheet" href="${stamp(file)}">`);
if (stamped !== html) fs.writeFileSync(path.join(root, "index.html"), stamped);

// 2. Single-file copy
const bundled = stamped
  .replace(SCRIPT, (_, file) => "<script>\n" + read(file).replace(/<\/script/gi, "<\\/script") + "\n</script>")
  .replace(STYLESHEET, (_, file) => "<style>\n" + read(file) + "</style>")
  .replace(IMAGE, (_, file, ext) => `src="data:${TYPES[ext]};base64,${fs.readFileSync(path.join(root, file)).toString("base64")}"`);
fs.writeFileSync(path.join(root, "overlap.html"), bundled);
console.log("Stamped file versions in index.html; wrote overlap.html (" + Math.round(bundled.length / 1024) + " KB)");
