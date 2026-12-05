import type { CSSProperties } from "react";
import Link from "next/link";
import { landing } from "@campus/shared/landing-copy";
import { APP_URL, LEGAL, SOCIALS, SUPPORT_EMAIL } from "@/lib/site";
import {
  BadgeCheckIcon,
  ChatBubbleIcon,
  CheckIcon,
  EyeOffIcon,
  FlagIcon,
  HeartIcon,
  InstagramIcon,
  MapPinIcon,
  PlusIcon,
  ShieldCheckIcon,
  SnapchatIcon,
  SparkleIcon,
  TikTokIcon,
  XIcon,
} from "./icons";
import { Logo } from "./logo";
import { PhoneMockup } from "./phone-mockup";
import { SplitWords } from "./split-words";
import { WaitlistForm } from "./waitlist-form";

const wrap = "mx-auto w-full max-w-6xl px-5 sm:px-8";
const eyebrow = "text-xs font-bold tracking-[0.14em] text-coral-ink uppercase";
const h2 = "font-display text-3xl leading-tight font-bold text-indigo sm:text-4xl";
const idx = (i: number) => ({ "--i": i }) as CSSProperties;

// The hero's decorative shapes: small, a little different in colour, and out of the way. Each drifts slowly (GSAP, desktop and
// phones) and, on a desktop with a mouse, follows the pointer a little (data-depth). They're hidden from screen readers.
const SHAPES = [
  { Icon: HeartIcon, pos: "top-[3%] left-[2%] size-7 text-coral", depth: 18, small: true },
  { Icon: SparkleIcon, pos: "top-[1%] left-[46%] size-8 text-sunny", depth: 26, small: true },
  { Icon: ChatBubbleIcon, pos: "top-[10%] right-[3%] size-10 text-mint", depth: 22, small: false },
  { Icon: SparkleIcon, pos: "bottom-[12%] left-[6%] size-6 text-lilac", depth: 14, small: false },
  { Icon: HeartIcon, pos: "right-[8%] bottom-[5%] size-8 text-sunny", depth: 30, small: true },
  { Icon: ChatBubbleIcon, pos: "bottom-[2%] left-[48%] size-8 text-coral", depth: 16, small: false },
] as const;

export function Hero() {
  const h = landing.hero;
  return (
    <section data-hero className="grain relative isolate overflow-hidden">
      <div aria-hidden className="hero-blobs" />
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        {SHAPES.map(({ Icon, pos, depth, small }, i) => (
          <span key={i} data-depth={depth} className={`absolute ${pos} ${small ? "" : "hidden sm:block"}`}>
            <span data-float className="block">
              <Icon className="size-full" />
            </span>
          </span>
        ))}
      </div>
      <div className={`${wrap} grid items-center gap-12 py-10 sm:py-14 lg:grid-cols-[1.1fr_0.9fr] lg:gap-8 lg:py-16`}>
        <div className="flex flex-col gap-6">
          <p className="intro inline-flex w-fit items-center gap-2 rounded-full bg-card px-3.5 py-1.5 text-xs font-bold text-indigo shadow-soft" style={idx(0)}>
            <BadgeCheckIcon className="size-4 text-mint" />
            {h.pill}
          </p>
          <h1 className="font-display text-[44px] leading-[1.05] font-bold tracking-tight text-indigo sm:text-6xl lg:text-7xl">
            <SplitWords text={h.title} variant="rise" />
          </h1>
          <p className="intro max-w-lg text-lg leading-relaxed text-muted" style={idx(4)}>
            {h.body}
          </p>
          <div id="waitlist" className="intro-still max-w-lg" style={idx(5)}>
            <WaitlistForm />
          </div>
        </div>
        <div data-tilt-phone className="intro-phone">
          <PhoneMockup />
        </div>
      </div>
    </section>
  );
}

/** A slow marquee of the brand's promises. Pure CSS; it pauses on hover and off screen, and stands still (wrapped) with reduced motion. */
export function TrustStrip() {
  const icons = [ShieldCheckIcon, SparkleIcon, FlagIcon, ShieldCheckIcon, FlagIcon];
  const colors = ["text-mint", "text-sunny", "text-lilac", "text-mint", "text-sunny"];
  const list = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined} className={`marquee-list flex shrink-0 items-center gap-x-10 pr-10 ${hidden ? "marquee-dup" : ""}`}>
      {landing.trust.map((t, i) => {
        const Icon = icons[i % icons.length];
        return (
          <li key={t} className="flex items-center gap-3 text-sm font-bold whitespace-nowrap">
            <Icon className={`size-5 shrink-0 ${colors[i % colors.length]}`} />
            {t}
          </li>
        );
      })}
    </ul>
  );
  return (
    <section aria-label="What you can count on" className="bg-indigo text-cream">
      <div data-marquee className="marquee py-5">
        <div className="marquee-track">
          {list(false)}
          {list(true)}
        </div>
      </div>
    </section>
  );
}

export function WhatIsKupeed() {
  const w = landing.whatIs;
  return (
    <section id="what-is-kupeed" className={`${wrap} pt-16 sm:pt-20`}>
      <div className="rounded-[32px] bg-card p-6 shadow-soft sm:p-10">
        <p className={eyebrow}>{w.eyebrow}</p>
        <h2 className={`${h2} mt-3 max-w-2xl`}>{w.title}</h2>
        <div className="mt-5 grid gap-4 text-base leading-relaxed text-muted md:grid-cols-3 md:gap-6">
          {w.paragraphs.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-bold text-coral-text">
          <Link href="/universities/nile-university" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Kupeed at Nile University
          </Link>
          <Link href="/about" className="inline-flex min-h-11 items-center underline underline-offset-4">
            About Kupeed
          </Link>
          <Link href="/safety" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Safety &amp; verification
          </Link>
          <a href={APP_URL} className="inline-flex min-h-11 items-center text-indigo underline underline-offset-4">
            Open student app (invite code required)
          </a>
        </div>
      </div>
    </section>
  );
}

export function HowItWorks() {
  const h = landing.how;
  const tints = ["bg-mint-tint", "bg-sunny-tint", "bg-coral-tint"];
  const dotPos = ["left-[16.66%]", "left-1/2", "left-[83.33%]"];
  return (
    <section id="how-it-works" data-how className={`${wrap} py-16 sm:py-20`}>
      <div data-how-pin>
        <p className={eyebrow}>{h.eyebrow}</p>
        <h2 className={`${h2} mt-3 max-w-xl`} data-mask-group>
          <SplitWords text={h.title} variant="mask" />
        </h2>
        {/* A line that joins the three steps. It is drawn as you scroll on a desktop; on phones it isn't shown. */}
        <div aria-hidden className="relative mt-10 hidden h-12 md:block">
          <svg viewBox="0 0 900 48" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <path
              data-how-path
              pathLength={1}
              d="M150 24 C 230 -6, 300 54, 450 24 S 670 -6, 750 24"
              fill="none"
              stroke="#FF6B57"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray="1"
              strokeDashoffset="0"
            />
          </svg>
          {dotPos.map((p, i) => (
            <span key={i} className={`absolute top-1/2 ${p} -translate-x-1/2 -translate-y-1/2`}>
              <span data-how-dot className="block size-4 rounded-full bg-coral ring-4 ring-cream" />
            </span>
          ))}
        </div>
        <ol className="mt-10 grid gap-5 md:mt-2 md:grid-cols-3">
          {h.steps.map((s, i) => (
            <li key={s.title} data-how-card className="flex flex-col gap-3 rounded-[28px] bg-card p-6 shadow-soft">
              <span
                data-how-badge
                className={`font-display flex size-10 items-center justify-center rounded-xl text-lg font-bold text-ink-fixed ${tints[i]}`}
                aria-hidden
              >
                {i + 1}
              </span>
              <h3 className="font-display text-xl font-bold text-indigo">{s.title}</h3>
              <p className="text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function WhyKupeed() {
  const w = landing.why;
  return (
    <section id="why" className="bg-coral-tint">
      <div className={`${wrap} grid gap-10 py-16 sm:py-20 lg:grid-cols-2 lg:gap-16`}>
        <div className="flex flex-col gap-5">
          <p className={eyebrow}>{w.eyebrow}</p>
          <h2 className={h2} data-mask-group>
            <SplitWords text={w.title} variant="mask" />
          </h2>
          {w.paragraphs.map((p) => (
            <p key={p} data-reveal className="text-lg leading-relaxed text-ink-fixed/80">
              {p}
            </p>
          ))}
        </div>
        <div className="flex flex-col gap-3" role="table" aria-label={`${w.columns.others} compared with ${w.columns.us}`}>
          <div role="row" className="grid grid-cols-2 gap-3 px-4 text-[11px] font-bold tracking-wider text-muted uppercase">
            <span role="columnheader">{w.columns.others}</span>
            <span role="columnheader" className="text-coral-ink">
              {w.columns.us}
            </span>
          </div>
          {w.rows.map((r) => (
            <div key={r.us} role="row" data-reveal data-tilt className="lift grid grid-cols-2 gap-3 rounded-2xl bg-card px-4 py-3.5 text-sm shadow-soft">
              <span role="cell" className="flex items-start gap-2 text-muted">
                <XIcon className="mt-0.5 size-4 shrink-0" />
                <span className="sr-only">{w.no}: </span>
                {r.others}
              </span>
              <span role="cell" className="flex items-start gap-2 font-bold text-indigo">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-mint-deep" />
                <span className="sr-only">{w.yes}: </span>
                {r.us}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Calm on purpose: the motion here is slow fades, small rises and line icons drawn in. Nothing bounces. */
export function Safety() {
  const s = landing.safety;
  const icons = [ShieldCheckIcon, FlagIcon, EyeOffIcon, MapPinIcon];
  const colors = ["text-mint", "text-coral", "text-sunny", "text-mint"];
  return (
    <section id="safety" data-calm className="bg-indigo text-cream">
      <div className={`${wrap} py-16 sm:py-20`}>
        <p className={`${eyebrow} text-sunny`}>{s.eyebrow}</p>
        <h2 className="font-display mt-3 max-w-xl text-3xl leading-tight font-bold sm:text-4xl">{s.title}</h2>
        <p className="mt-3 text-lilac">{s.sub}</p>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {s.cards.map((c, i) => {
            const Icon = icons[i];
            return (
              <li key={c.title} data-calm-item className="flex flex-col gap-3 rounded-[24px] bg-indigo-soft p-5">
                <span data-draw className="inline-flex w-fit">
                  <Icon className={`size-6 ${colors[i]}`} />
                </span>
                <h3 className="font-display text-lg font-bold">{c.title}</h3>
                <p className="text-sm leading-relaxed text-lilac">{c.body}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

export function MoreThanMatches() {
  const m = landing.more;
  return (
    <section data-more className={`${wrap} grid items-center gap-10 py-16 sm:py-20 lg:grid-cols-2 lg:gap-16`}>
      <div className="flex flex-col gap-5">
        <p className={eyebrow}>{m.eyebrow}</p>
        <h2 className={h2} data-mask-group>
          <SplitWords text={m.title} variant="mask" />
        </h2>
        <p data-reveal className="text-lg leading-relaxed text-muted">
          {m.body}
        </p>
      </div>
      {/* On phones this is a swipeable row (native scrolling, snapping to each card). From sm up it is a grid. */}
      <div
        role="group"
        aria-label={m.title}
        tabIndex={0}
        className="more-row -mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0"
      >
        <div data-drift="14" className="flex min-w-[78%] snap-center flex-col gap-3 rounded-3xl bg-sunny-tint p-5 text-ink-fixed sm:min-w-0">
          <p className="text-[11px] font-bold tracking-wider uppercase">{m.question.label}</p>
          <p className="font-display text-lg leading-tight font-bold">{m.question.text}</p>
          <div className="flex flex-col gap-1.5" aria-hidden>
            <span className="block h-2.5 w-full rounded-full bg-white">
              <span className="block h-full w-[62%] rounded-full bg-coral" />
            </span>
            <span className="block h-2.5 w-full rounded-full bg-white">
              <span className="block h-full w-[38%] rounded-full bg-lilac" />
            </span>
          </div>
        </div>
        <div data-drift="-10" className="flex min-w-[78%] snap-center flex-col gap-3 rounded-3xl bg-mint-tint p-5 text-ink-fixed sm:min-w-0">
          <p className="text-[11px] font-bold tracking-wider uppercase">{m.game.label}</p>
          <p className="font-display text-lg leading-tight font-bold">{m.game.text}</p>
        </div>
        <div data-drift="8" className="flex min-w-[78%] snap-center flex-col gap-2 rounded-3xl bg-indigo p-5 text-cream sm:col-span-2 sm:min-w-0">
          <p className="text-[11px] font-bold tracking-wider text-sunny uppercase">{m.socials.label}</p>
          <p className="font-display text-lg leading-snug font-bold">{m.socials.text}</p>
        </div>
      </div>
    </section>
  );
}

export function Faq() {
  const f = landing.faq;
  return (
    <section id="faq" className="grain relative bg-sand">
      <div className={`${wrap} py-16 sm:py-20`}>
        <div className="mx-auto max-w-2xl">
          <p className={eyebrow}>{f.eyebrow}</p>
          <h2 className={`${h2} mt-3`} data-mask-group>
            <SplitWords text={f.title} variant="mask" />
          </h2>
          <div className="mt-8 flex flex-col gap-3">
            {f.items.map((item) => (
              <details key={item.q} data-faq className="group rounded-2xl bg-card shadow-soft">
                <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-2xl px-5 py-3 font-bold text-indigo">
                  {item.q}
                  <PlusIcon className="faq-plus size-5 shrink-0 text-muted transition-transform" />
                </summary>
                <div data-faq-panel className="overflow-hidden">
                  <p className="px-5 pb-5 text-muted">{item.a}</p>
                </div>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function FinalCta() {
  const c = landing.cta;
  return (
    <section data-cta className={`${wrap} py-16 sm:py-20`}>
      <div className="relative flex flex-col items-start justify-between gap-6 overflow-hidden rounded-[32px] bg-coral p-8 text-ink-fixed sm:flex-row sm:items-center sm:p-12">
        <SparkleIcon className="absolute top-5 right-6 size-7 text-sunny" />
        <div className="flex flex-col gap-2">
          <h2 data-cta-words className="font-display text-3xl leading-tight font-bold sm:text-4xl">
            <SplitWords text={c.title} variant="mask" />
          </h2>
          <p className="font-medium">{c.body}</p>
        </div>
        <Link
          href="/#waitlist"
          data-join
          data-magnetic
          className="font-display inline-flex min-h-14 shrink-0 items-center rounded-[20px] bg-indigo px-7 text-lg font-semibold text-cream shadow-chunky-indigo transition-transform active:translate-y-1"
        >
          {c.button}
        </Link>
      </div>
    </section>
  );
}

/** A quiet band for people who want Kupeed at a school that isn't on the list yet. */
export function AmbassadorBand() {
  const c = landing.ambassadorBand;
  return (
    <section data-reveal className={`${wrap} pb-16`}>
      <div className="flex flex-col items-start justify-between gap-4 rounded-3xl bg-card p-6 shadow-soft sm:flex-row sm:items-center sm:p-8">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-xl font-bold text-indigo">{c.title}</h2>
          <p className="text-muted">{c.body}</p>
        </div>
        <Link href="/ambassadors" className="inline-flex min-h-11 shrink-0 items-center font-bold text-coral-text underline underline-offset-4">
          {c.button}
        </Link>
      </div>
    </section>
  );
}

export function SiteFooter() {
  const f = landing.footer;
  const link = "inline-flex min-h-11 items-center text-sm font-semibold text-indigo underline-offset-4 hover:underline";
  return (
    <footer data-footer-reveal className="border-t border-line/60 pb-[env(safe-area-inset-bottom)]">
      <div className={`${wrap} flex flex-col gap-6 py-10`}>
        <div className="flex flex-col items-start justify-between gap-4 lg:flex-row lg:items-center">
          <Logo />
          <nav aria-label={f.legalAria} className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <Link href="/about" className={link}>
              {f.links.about}
            </Link>
            <Link href="/how-it-works" className={link}>
              {f.links.how}
            </Link>
            <Link href="/safety" className={link}>
              {f.links.safety}
            </Link>
            <Link href="/faq" className={link}>
              {f.links.faq}
            </Link>
            <Link href="/universities" className={link}>
              {f.links.universities}
            </Link>
            <Link href="/ambassadors" className={link}>
              {f.links.ambassadors}
            </Link>
            <Link href={LEGAL.privacy} className={link}>
              {f.links.privacy}
            </Link>
            <Link href={LEGAL.terms} className={link}>
              {f.links.terms}
            </Link>
            <Link href={LEGAL.guidelines} className={link}>
              {f.links.guidelines}
            </Link>
            <Link href="/contact" className={link}>
              {f.links.contact}
            </Link>
            <a href={SOCIALS.instagram} rel="noopener noreferrer" target="_blank" className={`${link} gap-1.5`}>
              <InstagramIcon className="size-4" />
              {f.links.instagram}
            </a>
            <a href={SOCIALS.tiktok} rel="noopener noreferrer" target="_blank" className={`${link} gap-1.5`}>
              <TikTokIcon className="size-4" />
              {f.links.tiktok}
            </a>
            <a href={SOCIALS.snapchat} rel="noopener noreferrer" target="_blank" className={`${link} gap-1.5`}>
              <SnapchatIcon className="size-4" />
              {f.links.snapchat}
            </a>
          </nav>
        </div>
        <p className="max-w-3xl text-xs leading-relaxed text-muted">
          © {new Date().getFullYear()} Kupeed. {f.disclaimer} Contact:{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-indigo underline underline-offset-2">
            {SUPPORT_EMAIL}
          </a>
          .
        </p>
      </div>
    </footer>
  );
}
