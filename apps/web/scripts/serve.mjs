// A tiny static file server for the exported site (out/), for checking it locally: `pnpm --filter web build && pnpm --filter web start`.
// It behaves like the real host: /confirm serves confirm.html, and unknown paths get 404.html.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const OUT = path.resolve(import.meta.dirname, "..", "out");
const PORT = Number(process.env.PORT ?? 3002);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml; charset=utf-8", ".json": "application/json" };

function resolveFile(urlPath) {
  const clean = decodeURIComponent(urlPath.split("?")[0]).replace(/\/+$/, "") || "/index";
  for (const candidate of [clean, `${clean}.html`, `${clean}/index.html`]) {
    const file = path.join(OUT, candidate);
    if (file.startsWith(OUT) && fs.existsSync(file) && fs.statSync(file).isFile()) return file;
  }
  return null;
}

http
  .createServer((req, res) => {
    const file = resolveFile(req.url ?? "/");
    const target = file ?? path.join(OUT, "404.html");
    const type = TYPES[path.extname(target)] ?? "application/octet-stream";
    let body = fs.readFileSync(target);
    const headers = { "Content-Type": type, "X-Content-Type-Options": "nosniff" };
    if (/gzip/.test(req.headers["accept-encoding"] ?? "") && /^(text|application\/(xml|json)|image\/svg)/.test(type)) {
      body = zlib.gzipSync(body);
      headers["Content-Encoding"] = "gzip";
    }
    res.writeHead(file ? 200 : 404, headers);
    res.end(body);
  })
  .listen(PORT, () => console.log(`Serving out/ on http://localhost:${PORT}`));
