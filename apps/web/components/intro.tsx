import { APP_NAME } from "@campus/shared/brand";
import { INTRO_SCRIPT } from "@/lib/intro";

// The loader is PURE CSS, and its styles are inline, so it is in the very first paint with no flash of the page behind it
// and needs no JavaScript to play or to leave:
//   0.10s  the arrow shoots in and through the heart        (the same shot as the header logo)
//   0.50s  the heart pops (a soft squash and stretch)
//   0.62s  the wordmark lifts in
//   0.90s  the cream sheet wipes upward (0.45s) while the hero's entrance starts underneath (see globals.css)
//   1.35s  gone (visibility hidden, so it can't catch a tap)
//   2.50s  a second, independent animation hides it regardless: the failsafe if anything above didn't run
// It never waits for an image or the network. With reduced motion it isn't shown at all. The page stays in the DOM below it.
const CRITICAL_CSS = `
.intro-overlay{position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;background:var(--color-cream,#FFF8F0);animation:intro-wipe .45s cubic-bezier(.16,1,.3,1) .9s forwards,intro-kill .01s 2.5s forwards}
.intro-inner{display:flex;flex-direction:column;align-items:center;gap:14px}
.intro-mark{width:96px;height:96px;overflow:visible}
.intro-arrow{animation:intro-shoot .45s cubic-bezier(.16,1,.3,1) .1s both}
.intro-heart{transform-box:fill-box;transform-origin:50% 100%;animation:intro-pop .5s cubic-bezier(.34,1.56,.64,1) .5s both}
.intro-word{font-family:var(--font-fredoka),system-ui,sans-serif;font-weight:700;font-size:2rem;line-height:1;letter-spacing:-.02em;color:var(--color-ink-fixed,#1E1B4B);animation:intro-word .4s cubic-bezier(.16,1,.3,1) .62s both}
@keyframes intro-shoot{from{transform:translate(-26px,22px);opacity:0}15%{opacity:1}to{transform:none;opacity:1}}
@keyframes intro-pop{0%{transform:scale(1)}35%{transform:scale(1.16,.84)}65%{transform:scale(.95,1.07)}100%{transform:scale(1)}}
@keyframes intro-word{from{opacity:0;transform:translateY(10px)}}
@keyframes intro-wipe{to{transform:translateY(-100%);visibility:hidden}}
@keyframes intro-kill{to{visibility:hidden;pointer-events:none}}
html.no-intro .intro-overlay{display:none}
@media (prefers-reduced-motion:reduce){.intro-overlay{display:none}}
`.replace(/\n/g, "");

/** First thing in the page: decides, before any paint, whether this tab has already seen the intro. */
export function IntroScript() {
  return <script data-intro dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />;
}

/** The overlay. aria-hidden: it is decoration; the page underneath is what assistive technology and crawlers read. */
export function Intro() {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CRITICAL_CSS }} />
      <div className="intro-overlay" aria-hidden="true" data-intro-overlay>
        <div className="intro-inner">
          <svg viewBox="0 0 64 64" className="intro-mark">
            <path className="intro-heart" d="M32 50 C14 38 10 26 17 19 C23 13 29 16 32 22 C35 16 41 13 47 19 C54 26 50 38 32 50Z" fill="#FF6B57" />
            <g className="intro-arrow">
              <path d="M14.5 46.5 L44.7 21.4" stroke="#FFF8F0" strokeWidth="5.4" strokeLinecap="round" fill="none" />
              <path d="M50.5 16.5 L47.04 24.06 L42.44 18.54Z" fill="#FFF8F0" stroke="#FFF8F0" strokeWidth="2.6" strokeLinejoin="round" />
              <path d="M14.5 46.5 L44.7 21.4" stroke="#2D2A6E" strokeWidth="2.6" strokeLinecap="round" fill="none" />
              <path d="M50.5 16.5 L47.04 24.06 L42.44 18.54Z" fill="#2D2A6E" stroke="#2D2A6E" strokeWidth="1.4" strokeLinejoin="round" />
            </g>
          </svg>
          <span className="intro-word">{APP_NAME.toLowerCase()}</span>
        </div>
      </div>
    </>
  );
}
