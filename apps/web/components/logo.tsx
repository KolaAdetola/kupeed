import Link from "next/link";
import { landing } from "@campus/shared/landing-copy";

/**
 * The heart-and-arrow mark (the same one as the app icon) beside the lower-case wordmark.
 * In the header the arrow shoots through the heart once, and the heart pops (pure CSS, see globals.css, so it needs no
 * JavaScript and runs at first paint).
 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link href="/" aria-label={landing.nav.logoLabel} className={`inline-flex min-h-11 items-center gap-2 ${className}`}>
      <svg viewBox="0 0 64 64" className="size-8 shrink-0" aria-hidden data-logo>
        <path className="logo-heart" d="M32 50 C14 38 10 26 17 19 C23 13 29 16 32 22 C35 16 41 13 47 19 C54 26 50 38 32 50Z" fill="#FF6B57" />
        <g className="logo-arrow" data-logo-arrow>
          <path d="M14.5 46.5 L44.7 21.4" stroke="#FFF8F0" strokeWidth="5.4" strokeLinecap="round" fill="none" />
          <path d="M50.5 16.5 L47.04 24.06 L42.44 18.54Z" fill="#FFF8F0" stroke="#FFF8F0" strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M14.5 46.5 L44.7 21.4" stroke="#2D2A6E" strokeWidth="2.6" strokeLinecap="round" fill="none" />
          <path d="M50.5 16.5 L47.04 24.06 L42.44 18.54Z" fill="#2D2A6E" stroke="#2D2A6E" strokeWidth="1.4" strokeLinejoin="round" />
        </g>
      </svg>
      <span className="font-display text-2xl leading-none font-bold tracking-tight text-indigo">kupeed</span>
    </Link>
  );
}
