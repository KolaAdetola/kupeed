// After `next build` (output: "export"), this takes the framework runtime out of the HTML in out/.
//
// The landing page is fully rendered at build time and needs no React in the browser: the FAQ is native <details>, the
// menu is CSS, and the one interactive part (the waitlist form) is public/waitlist.js, plain JavaScript of a few KB.
// Next adds ~145 KB (compressed) of React and its own runtime to every page, which is far more than the page needs
// and more than the project's budget of 100 KB. So here we remove:
//   - every <script> that loads from /_next/ and every inline <script> Next adds for hydration
//   - script preloads
//   - the unused JavaScript files in out/_next/static/chunks
// and keep: CSS, fonts, JSON data scripts (type="application/json" or "application/ld+json") and our own small scripts:
// /waitlist.js, /ambassador.js and /motion.js (which loads GSAP lazily, after the page has painted), and Vercel's own
// analytics script /_vercel/insights/script.js (added only when building on Vercel).
import fs from "node:fs";
import path from "node:path";

const OUT = path.resolve(import.meta.dirname, "..", "out");
if (!fs.existsSync(OUT)) {
  console.error("strip-next-runtime: out/ not found. Run `next build` first.");
  process.exit(1);
}

const KEEP_SCRIPT = /<script\b[^>]*\b(type="application\/(ld\+)?json"|data-intro|src="\/(waitlist|ambassador|motion)\.js"|src="\/_vercel\/insights\/script\.js")[^>]*>/i;
let files = 0;
let removed = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p);
    else if (entry.name.endsWith(".html")) strip(p);
  }
}

function strip(file) {
  let html = fs.readFileSync(file, "utf8");
  const before = html.length;
  html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (tag) => {
    if (KEEP_SCRIPT.test(tag.slice(0, tag.indexOf(">") + 1))) return tag;
    removed++;
    return "";
  });
  html = html.replace(/<link\b[^>]*\brel="(modulepreload|preload)"[^>]*\bas="script"[^>]*>/gi, () => (removed++, ""));
  html = html.replace(/<link\b[^>]*\bas="script"[^>]*\brel="(modulepreload|preload)"[^>]*>/gi, () => (removed++, ""));
  fs.writeFileSync(file, html);
  files++;
  const left = [...html.matchAll(/<script\b[^>]*>/gi)].map((m) => m[0]).filter((t) => !KEEP_SCRIPT.test(t));
  if (left.length) {
    console.error(`strip-next-runtime: ${path.relative(OUT, file)} still has scripts:`, left.slice(0, 3));
    process.exit(1);
  }
  if (/\/_next\/static\/chunks\/[^"']+\.js/.test(html)) {
    console.error(`strip-next-runtime: ${path.relative(OUT, file)} still points at framework JavaScript`);
    process.exit(1);
  }
  console.log(`  ${path.relative(OUT, file).padEnd(18)} ${((before - html.length) / 1024).toFixed(0).padStart(4)} KB of runtime removed`);
}

walk(OUT);

// The framework's JavaScript files are no longer referenced by anything: don't deploy them.
const chunks = path.join(OUT, "_next", "static", "chunks");
let deleted = 0;
if (fs.existsSync(chunks)) {
  for (const f of fs.readdirSync(chunks)) {
    if (f.endsWith(".js")) {
      fs.rmSync(path.join(chunks, f));
      deleted++;
    }
  }
}
console.log(`strip-next-runtime: ${files} pages cleaned, ${removed} tags removed, ${deleted} unused script files deleted.`);
