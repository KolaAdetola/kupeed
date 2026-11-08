import { landing } from "@campus/shared/landing-copy";
import { Logo } from "./logo";

/** Sticky header. The anchor links hide on small screens (the button stays), so it needs no menu and no JavaScript. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line/60 bg-surface/90 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <Logo />
        <nav aria-label={landing.nav.ariaLabel} className="hidden items-center gap-7 lg:flex">
          {landing.nav.links.map((l) => (
            <a key={l.href} href={l.href} className="inline-flex min-h-11 items-center text-sm font-semibold text-indigo hover:underline underline-offset-4">
              {l.label}
            </a>
          ))}
        </nav>
        <a
          href="#waitlist"
          className="font-display inline-flex min-h-11 items-center rounded-2xl bg-coral px-5 text-base font-semibold text-ink-fixed shadow-chunky-coral transition-transform active:translate-y-1"
        >
          {landing.nav.cta}
        </a>
      </div>
    </header>
  );
}
