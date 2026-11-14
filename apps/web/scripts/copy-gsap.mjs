// Copies the GSAP files the landing page uses from node_modules into public/vendor/gsap/, so the browser loads them
// from our own address (the Content-Security-Policy only allows our own scripts, plus Cloudflare's bot check).
// GSAP is a dev dependency on purpose: it is not bundled into any page; public/motion.js loads these files lazily, after
// the page has painted, and only for visitors who haven't asked for reduced motion.
//   gsap.min.js          core               ~28 KB compressed
//   ScrollTrigger.min.js scroll animations  ~18 KB compressed
//   Flip.min.js          layout morphs      ~10 KB compressed, loaded only when the form is sent
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const dist = path.join(path.dirname(require.resolve("gsap/package.json")), "dist");
const out = path.resolve(import.meta.dirname, "..", "public", "vendor", "gsap");
fs.mkdirSync(out, { recursive: true });
for (const f of ["gsap.min.js", "ScrollTrigger.min.js", "Flip.min.js"]) {
  fs.copyFileSync(path.join(dist, f), path.join(out, f));
}
console.log("copy-gsap: gsap, ScrollTrigger and Flip copied to public/vendor/gsap");
