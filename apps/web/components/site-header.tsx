import Link from "next/link";
import { landing } from "@campus/shared/landing-copy";
import { MenuIcon } from "./icons";
import { Logo } from "./logo";

/**
 * Sticky header. Wide screens show the anchor links (with an underline that slides to the section you're reading);
 * smaller screens get a menu built from a native <details>, so it opens and closes without JavaScript.
 * public/motion.js adds: the blurred background after a little scrolling, hide-on-scroll-down, the sliding underline
 * and the menu's staggered open.
 */
export function SiteHeader() {
  const n = landing.nav;
  const join =
    "font-display inline-flex min-h-11 items-center rounded-2xl bg-coral px-4 text-base font-semibold text-ink-fixed shadow-chunky-coral transition-transform active:translate-y-1 sm:px-5";
  return (
    <header data-nav className="site-nav sticky top-0 z-40 will-change-transform">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-5 sm:px-8">
        <Logo />
        <nav aria-label={n.ariaLabel} className="relative hidden items-center gap-7 lg:flex">
          {n.links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              data-nav-link
              className="inline-flex min-h-11 items-center text-sm font-semibold text-indigo underline-offset-4 hover:underline aria-[current=location]:font-bold"
            >
              {l.label}
            </a>
          ))}
          <span data-nav-underline aria-hidden className="pointer-events-none absolute bottom-1 left-0 h-0.5 w-0 rounded-full bg-coral opacity-0" />
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/#waitlist" data-join aria-label={n.cta} className={join}>
            <span className="sm:hidden">{n.ctaShort}</span>
            <span className="hidden sm:inline">{n.cta}</span>
          </Link>
          <details data-menu className="relative lg:hidden">
            <summary
              aria-label={n.menu}
              className="flex size-11 cursor-pointer items-center justify-center rounded-2xl bg-card text-indigo shadow-soft [&::-webkit-details-marker]:hidden"
            >
              <MenuIcon className="size-6" />
            </summary>
            <div className="absolute top-13 right-0 w-64 rounded-3xl bg-card p-2 shadow-lifted">
              <ul>
                {n.links.map((l) => (
                  <li key={l.href} data-menu-item>
                    <a href={l.href} className="flex min-h-11 items-center rounded-2xl px-4 font-bold text-indigo hover:bg-sunk">
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
