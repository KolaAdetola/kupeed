# Landing page: plan and result (apps/web)

Status: **done.** The plan below was agreed first (the owner chose "go with your recommendations"), then built phase by phase.
This file records what was planned, what changed, and what was deliberately not done.

## 1. Starting point

A static export (`next build` writes plain HTML to `out/`, then `scripts/strip-next-runtime.mjs` deletes the framework's JavaScript).
Before this pass the page shipped about 3 KB of JavaScript (`waitlist.js`), had no motion, a plain select and checkbox form, no mobile menu,
a flat hero and a text-swap success state. CLAUDE.md rule 22 protects the small JavaScript budget (Next alone would add about 145 KB compressed).

## 2. Where the brief and the project disagreed, and what was done

1. **React `useGSAP()` vs the JavaScript budget.** Client components would bring back about 145 KB of React and Next runtime. **Done instead:** plain scripts that call GSAP
   directly. `gsap.matchMedia()` gives the desktop, mobile and reduced-motion branches and cleans up when a condition changes; `gsap.context()` is not needed because
   `matchMedia` already scopes and reverts. `@gsap/react` is not installed (it needs React). GSAP files are copied to `public/vendor/gsap/` at build time (so
   the Content-Security-Policy stays `script-src 'self'`) and are loaded only after the page has painted, never with reduced motion.
2. **"Already on the list" for a duplicate email.** Not done, on purpose: a repeat sign-up gets exactly the same answer as a new one (otherwise the form
   reveals who is on the list). The browser test checks that the two answers are identical.
3. **Waitlist count.** Not shown: there is no real, thresholded count to show.
4. **Canonical address:** `NEXT_PUBLIC_SITE_URL` (set it to `https://kupeed.com.ng`); `www` should redirect to it in Vercel.
5. **support@kupeed.com.ng:** the footer shows "Contact us" only once `NEXT_PUBLIC_SUPPORT_EMAIL` is set.
6. **Footer line:** "not run or endorsed by Nile University or any other university".
7. **Anchors:** the existing ids `#waitlist` and `#how-it-works` are kept (links from emails and the ambassador page use them).
8. **FAQ:** native `<details>` (works without JavaScript), enhanced with a GSAP height ease and "one open at a time"; `aria-expanded` is kept in step.
9. **Honeypot:** a hidden field the `waitlist` function silently drops. **The function must be redeployed** (Verify JWT off).
10. **SplitText was not used.** The words are split at build time (`components/split-words.tsx`), so there is no JavaScript, no layout shift and the hero headline rises
    in at first paint with CSS alone. GSAP slides the other headings (masked) as they scroll in. DrawSVG was not needed either (a stroke-dashoffset tween does the
    same for 0 KB); Flip is loaded only when the form is sent successfully.

## 3. What was built

- **Motion language** (`public/motion.js`): eases `expo.out` and `back.out(1.6)`, durations 0.4, 0.7 and 1.1 s, stagger 0.06 s. Only transform, opacity and SVG stroke animate.
  All measuring happens before any animation starts (no forced reflow per element). Idle loops stop off screen. `ScrollTrigger.refresh()` runs after fonts load.
- **Header:** transparent at the top, blurred cream with a soft shadow after 40 px; hides on scroll down and returns on scroll up; an underline slides to the section being read;
  a real mobile menu (a native `<details>`, so it works without JavaScript) with a staggered open, closing on Escape, outside taps and links.
- **Hero:** words rise in at first paint (CSS), the subtext, form and phone follow; the logo's arrow shoots through the heart and the heart pops (CSS, once); drifting hearts,
  sparkles and chat bubbles; desktop mouse parallax and the phone leaning toward the cursor (GSAP `quickTo`); soft colour pools; light grain.
- **Marquee strip:** pure CSS, pauses on hover, focus, off screen and in a hidden tab; static and wrapped with reduced motion.
- **How it works:** a line drawn as you scroll, the three steps popping in as it reaches them, pinned for about one screen on desktop; a plain stagger on phones.
  The cards are never faded, only slid, so their text always has full contrast.
- **Why:** masked headline, reveals, a gentle 3D lean on the comparison rows (desktop). **Safety:** calm: slow fades, small rises, line icons drawn in, no bounce.
  **More than matches:** a light parallax on desktop; a native snap-scrolling row on phones. **FAQ, final CTA** (words lift in, magnetic button, smooth scroll to the form and
  focus on the email field), **footer reveal.**
- **Form:** floating labels (transform only), checks on blur, an `aria-live` error summary whose items focus the field, the year as a real radio group with a sliding pill,
  a styled real checkbox, button states (idle, sending with a spinner and no layout shift), a gentle shake on errors (none with reduced motion), offline detection that keeps what was
  typed, a honeypot, and a success moment (the card eases to its new size with Flip, the heart pops, a few hearts and sparkles made from plain elements burst out and tidy away).
- **SEO:** title "Kupeed: campus dating at Nile University, built on trust", canonical, Open Graph and Twitter tags, `robots`, `sitemap` (now includes `/ambassadors`),
  theme colour, favicons, Organization and FAQPage JSON-LD.
- **Colour:** a new darkest-coral token (`--color-coral-ink`) for small text on the tinted and sand backgrounds (the old coral text was 4.25:1 there).

## 4. Measured

- **JavaScript:** about 9 KB compressed at first paint (`waitlist.js` + `motion.js`). GSAP core + ScrollTrigger (about 47 KB compressed) load after the page has painted, and not at all with
  reduced motion. Flip (about 10 KB) loads only when the form succeeds.
- **Lighthouse (local build, simulated slow 4G and 4x CPU for mobile):** mobile performance 96 to 99 across runs, accessibility 100, best practices 100, SEO 100; desktop 100 / 100 / 100 / 100.
  Mobile LCP about 2.0 s, CLS 0, TBT 80 to 210 ms (varies run to run). Total page weight about 129 KiB.
- **Browser checks:** 360, 768 and 1440 px: no horizontal overflow, no layout shift (0.000), no console errors, nothing left invisible after scrolling through.
  JavaScript off: the headline, form and all five FAQ items are present and visible. Reduced motion: no animation at all, no GSAP downloaded, every card plainly visible.
  Tap targets all 44 px or more; every text and background pair meets WCAG AA; keyboard-only: Tab reaches everything with a visible focus ring; the menu, FAQ and Join button work by keyboard.
- **Form (66 checks, real browser, fake Cloudflare and function):** the 18+ gate, validation on blur, the summary, the sliding pill, "Other" school, success, paused emails,
  identical answer for a duplicate, the honeypot, every error the function can return, offline, a dropped connection, no bot check, reduced motion, the confirm and unsubscribe pages.
  The `waitlist` function's own checks (51) include the honeypot.

## 5. Not done, and why

- **Generated OG image (`opengraph-image.tsx`):** the existing branded PNG is kept. A generated one needs the font fetched at build time, which would make an offline build fail; the PNG
  already shows the logo in the brand colours.
- **Minifying `motion.js` and `waitlist.js`:** about 3 KB of savings; it would need a build tool just for that.
- **No tab-hidden pause code for the floating shapes:** GSAP's ticker already stops when the tab is hidden, and the marquee pauses explicitly.
- **A waitlist count:** see 2.3.
- **Keyboard focus "lift" on the Why rows:** those rows are not interactive, so making them focusable would add useless tab stops. The lift is CSS on `:focus-within`, for cards that contain a link.
- **Real-device checks:** I could not test on a physical phone, a slow real network, Safari or Firefox; the numbers above come from Edge's engine and Lighthouse's simulation.

## 5b. The intro loader (added afterwards)

A cream full-screen sheet with the logo mark: the arrow shoots through the heart, the heart pops, the wordmark lifts in, then the sheet wipes upward while the hero enters
underneath (about 1.35 s in total). It is on the home page only.

- **Pure CSS, not `useGSAP`.** The brief asked for a client component using GSAP. That would not show until React and GSAP had loaded, which is exactly the flash the brief wants to avoid,
  and it would add the React runtime back. As server-rendered HTML with inline critical CSS it is in the very first paint and needs no JavaScript to play or to leave. It uses the same
  eases as the rest of the page (as CSS curves), and GSAP is not involved.
- **Failsafe:** a second, independent CSS animation hides it at 2.5 s. With JavaScript off, or if any script errors, the CSS alone still plays and removes it. Tested with the main exit
  animation removed, to prove the failsafe works on its own.
- **First visit per session only:** a 150-byte inline script uses `sessionStorage` (in try/catch) and adds `no-intro` to `<html>`; refreshes and coming back from another page in the
  same tab skip it. Blocked storage means it simply plays. The inline script is allowed through the Content-Security-Policy by hash; `scripts/check-csp.mjs` runs in `pnpm build` and
  fails with the new hash if the script's text ever changes.
- **Reduced motion:** the loader is not shown at all, and nothing in the hero waits for it.
- **Hand-off:** while the loader plays, the hero's entrance is delayed to start as the sheet lifts, and the header logo does not repeat the pop. On repeat visits the header logo plays as before.
- **No harm to the page:** the overlay is `aria-hidden`, fixed (no layout shift, measured CLS 0), only catches taps while it is visible, and never locks scrolling. The headline is
  fully opaque underneath the whole time.
- **Measured:** gone about 1.4 s after it first appears (1.35 s of animation); on Slow 4G with a 4x slower CPU it is up at first paint and gone about 1.4 s later. Lighthouse mobile
  before: performance 97 and 98; after: 99 and 99 (LCP 1.9 s both times, CLS 0). Desktop 100 before; after 100 and 97 (one run had 130 ms of blocking time, normal run-to-run variation).
  Speed Index, which Lighthouse measures from how quickly the page looks finished, is about 0.6 s slower on mobile (about 1.5 s before, 2.1 s after) because the sheet covers the page for the first 1.35 s.
  That is the cost of a brand moment; the score and LCP are unaffected.

## 6. Things to do on your side

- Redeploy the `waitlist` Edge Function (honeypot) with Verify JWT off.
- In Vercel (web project) set `NEXT_PUBLIC_SITE_URL=https://kupeed.com.ng`, and `NEXT_PUBLIC_SUPPORT_EMAIL` once the inbox exists; redeploy.
- Make `www.kupeed.com.ng` redirect to the main address (Vercel → Domains).
