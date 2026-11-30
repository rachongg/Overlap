#!/usr/bin/env node
// Serves the game locally:  npm start   (or: node tools/serve.js [port])
//
// index.html loads its scripts as separate files, which browsers block when the page is
// opened straight from disk, so it needs a server. (overlap.html works without one.)
// Only reachable from this computer.

const http = require("http");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const port = +(process.argv[2] || process.env.PORT || 4317);
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".json": "application/json", ".md": "text/markdown; charset=utf-8", ".csv": "text/csv; charset=utf-8"
};

http.createServer((req, res) => {
  let urlPath;
  try { urlPath = decodeURIComponent(req.url.split("?")[0]); }
  catch (e) { res.writeHead(400); res.end("Bad request"); return; } // malformed %-encoding
  const file = path.join(root, urlPath.endsWith("/") ? urlPath + "index.html" : urlPath);
  // Refuse anything outside the project folder (e.g. /../../etc/passwd).
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end("Forbidden"); return; }
  fs.readFile(file, (err, body) => {
    if (err) { res.writeHead(404); res.end("Not found"); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(body);
  });
}).listen(port, "127.0.0.1", () => console.log(`Overlap running at http://127.0.0.1:${port}/  (Ctrl+C to stop)`));
