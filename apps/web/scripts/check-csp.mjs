// After the build: every inline <script> that is left in out/ must be allowed by the Content-Security-Policy in vercel.json,
// by hash. The only one is the intro loader's tiny "have I seen this?" script (lib/intro.ts). If its text ever changes,
// its hash changes, the browser would refuse it, and the intro would show on every page load. This fails the build and prints
// the new value to put in vercel.json instead of letting that happen quietly.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const vercel = fs.readFileSync(path.join(root, "vercel.json"), "utf8");
let failed = false;

function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".html")) check(p);
  }
}

function check(file) {
  const html = fs.readFileSync(file, "utf8");
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1];
    if (/\bsrc=/.test(attrs) || /type="application\/(ld\+)?json"/.test(attrs)) continue; // files and data blocks are not executed inline
    const hash = `sha256-${crypto.createHash("sha256").update(m[2]).digest("base64")}`;
    if (!vercel.includes(`'${hash}'`)) {
      console.error(`check-csp: an inline script in ${path.relative(root, file)} is not allowed by vercel.json.\n  Add 'script-src' ... '${hash}'`);
      failed = true;
    }
  }
}

walk(path.join(root, "out"));
if (failed) process.exit(1);
console.log("check-csp: every inline script is allowed by the Content-Security-Policy.");
