import { landing } from "@campus/shared/landing-copy";
import { LEGAL, SOCIALS } from "@/lib/site";
import {
  BadgeCheckIcon,
  CheckIcon,
  EyeOffIcon,
  FlagIcon,
  InstagramIcon,
  MapPinIcon,
  PlusIcon,
  ShieldCheckIcon,
  SparkleIcon,
  TikTokIcon,
  XIcon,
} from "./icons";
import { Logo } from "./logo";
import { PhoneMockup } from "./phone-mockup";
import { WaitlistForm } from "./waitlist-form";

const wrap = "mx-auto w-full max-w-6xl px-5 sm:px-8";
const eyebrow = "text-xs font-bold tracking-[0.14em] text-coral-text uppercase";
const h2 = "font-display text-3xl leading-tight font-bold text-indigo sm:text-4xl";

export function Hero() {
  const h = landing.hero;
  return (
    <section className={`${wrap} grid items-center gap-12 py-10 sm:py-14 lg:grid-cols-[1.1fr_0.9fr] lg:gap-8 lg:py-16`}>
      <div className="flex flex-col gap-6">
        <p className="inline-flex w-fit items-center gap-2 rounded-full bg-card px-3.5 py-1.5 text-xs font-bold text-indigo shadow-soft">
          <BadgeCheckIcon className="size-4 text-mint" />
          {h.pill}
        </p>
        <h1 className="font-display text-[44px] leading-[1.05] font-bold tracking-tight text-indigo sm:text-6xl lg:text-7xl">{h.title}</h1>
        <p className="max-w-lg text-lg leading-relaxed text-muted">{h.body}</p>
        <div id="waitlist" className="max-w-lg">
          <WaitlistForm />
        </div>
      </div>
      <PhoneMockup />
    </section>
  );
}

export function TrustStrip() {
  const icons = [ShieldCheckIcon, SparkleIcon, FlagIcon];
  return (
    <section aria-label="What you can count on" className="bg-indigo text-cream">
      <ul className={`${wrap} grid gap-3 py-5 text-sm font-bold sm:grid-cols-3 sm:gap-6`}>
        {landing.trust.map((t, i) => {
          const Icon = icons[i];
          return (
            <li key={t} className="flex items-center gap-3 sm:justify-center">
              <Icon className={`size-5 shrink-0 ${i === 0 ? "text-mint" : i === 1 ? "text-sunny" : "text-lilac"}`} />
              {t}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function HowItWorks() {
  const h = landing.how;
  const tints = ["bg-mint-tint", "bg-sunny-tint", "bg-coral-tint"];
  return (
    <section id="how-it-works" className={`${wrap} py-16 sm:py-20`}>
      <p className={eyebrow}>{h.eyebrow}</p>
      <h2 className={`${h2} mt-3 max-w-xl`}>{h.title}</h2>
      <ol className="mt-10 grid gap-5 md:grid-cols-3">
        {h.steps.map((s, i) => (
          <li key={s.title} className="flex flex-col gap-3 rounded-[28px] bg-card p-6 shadow-soft">
            <span className={`font-display flex size-10 items-center justify-center rounded-xl text-lg font-bold text-ink-fixed ${tints[i]}`} aria-hidden>
              {i + 1}
            </span>
            <h3 className="font-display text-xl font-bold text-indigo">{s.title}</h3>
            <p className="text-muted">{s.body}</p>
          </li>
        ))}
      </ol>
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
          <h2 className={h2}>{w.title}</h2>
          {w.paragraphs.map((p) => (
            <p key={p} className="text-lg leading-relaxed text-ink-fixed/80">
              {p}
            </p>
          ))}
        </div>
        <div className="flex flex-col gap-3" role="table" aria-label={`${w.columns.others} compared with ${w.columns.us}`}>
          <div role="row" className="grid grid-cols-2 gap-3 px-4 text-[11px] font-bold tracking-wider text-muted uppercase">
            <span role="columnheader">{w.columns.others}</span>
            <span role="columnheader" className="text-coral-text">
              {w.columns.us}
            </span>
          </div>
          {w.rows.map((r) => (
            <div key={r.us} role="row" className="grid grid-cols-2 gap-3 rounded-2xl bg-card px-4 py-3.5 text-sm shadow-soft">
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

export function Safety() {
  const s = landing.safety;
  const icons = [ShieldCheckIcon, FlagIcon, EyeOffIcon, MapPinIcon];
  const colors = ["text-mint", "text-coral", "text-sunny", "text-mint"];
  return (
    <section id="safety" className="bg-indigo text-cream">
      <div className={`${wrap} py-16 sm:py-20`}>
        <p className={`${eyebrow} text-sunny`}>{s.eyebrow}</p>
        <h2 className="font-display mt-3 max-w-xl text-3xl leading-tight font-bold sm:text-4xl">{s.title}</h2>
        <p className="mt-3 text-lilac">{s.sub}</p>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {s.cards.map((c, i) => {
            const Icon = icons[i];
            return (
              <li key={c.title} className="flex flex-col gap-3 rounded-[24px] bg-indigo-soft p-5">
                <Icon className={`size-6 ${colors[i]}`} />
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
    <section className={`${wrap} grid items-center gap-10 py-16 sm:py-20 lg:grid-cols-2 lg:gap-16`}>
      <div className="flex flex-col gap-5">
        <p className={eyebrow}>{m.eyebrow}</p>
        <h2 className={h2}>{m.title}</h2>
        <p className="text-lg leading-relaxed text-muted">{m.body}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-3xl bg-sunny-tint p-5 text-ink-fixed">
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
        <div className="flex flex-col gap-3 rounded-3xl bg-mint-tint p-5 text-ink-fixed">
          <p className="text-[11px] font-bold tracking-wider uppercase">{m.game.label}</p>
          <p className="font-display text-lg leading-tight font-bold">{m.game.text}</p>
        </div>
        <div className="flex flex-col gap-2 rounded-3xl bg-indigo p-5 text-cream sm:col-span-2">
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
    <section id="faq" className="bg-sand">
      <div className={`${wrap} py-16 sm:py-20`}>
        <div className="mx-auto max-w-2xl">
          <p className={eyebrow}>{f.eyebrow}</p>
          <h2 className={`${h2} mt-3`}>{f.title}</h2>
          <div className="mt-8 flex flex-col gap-3">
            {f.items.map((item) => (
              <details key={item.q} className="group rounded-2xl bg-card shadow-soft">
                <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-2xl px-5 py-3 font-bold text-indigo">
                  {item.q}
                  <PlusIcon className="faq-plus size-5 shrink-0 text-muted transition-transform" />
                </summary>
                <p className="px-5 pb-5 text-muted">{item.a}</p>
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
    <section className={`${wrap} py-16 sm:py-20`}>
      <div className="relative flex flex-col items-start justify-between gap-6 overflow-hidden rounded-[32px] bg-coral p-8 text-ink-fixed sm:flex-row sm:items-center sm:p-12">
        <SparkleIcon className="absolute top-5 right-6 size-7 text-sunny" />
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-3xl leading-tight font-bold sm:text-4xl">{c.title}</h2>
          <p className="font-medium">{c.body}</p>
        </div>
        <a
          href="#waitlist"
          className="font-display inline-flex min-h-14 shrink-0 items-center rounded-[20px] bg-indigo px-7 text-lg font-semibold text-cream shadow-chunky-indigo transition-transform active:translate-y-1"
        >
          {c.button}
        </a>
      </div>
    </section>
  );
}

/** A quiet band for people who want Kupeed at a school that isn't on the list yet. */
export function AmbassadorBand() {
  const c = landing.ambassadorBand;
  return (
    <section className={`${wrap} pb-16`}>
      <div className="flex flex-col items-start justify-between gap-4 rounded-3xl bg-card p-6 shadow-soft sm:flex-row sm:items-center sm:p-8">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-xl font-bold text-indigo">{c.title}</h2>
          <p className="text-muted">{c.body}</p>
        </div>
        <a href="/ambassadors" className="inline-flex min-h-11 shrink-0 items-center font-bold text-coral-text underline underline-offset-4">
          {c.button}
        </a>
      </div>
    </section>
  );
}

export function SiteFooter() {
  const f = landing.footer;
  const link = "inline-flex min-h-11 items-center text-sm font-semibold text-indigo underline-offset-4 hover:underline";
  return (
    <footer className="border-t border-line/60">
      <div className={`${wrap} flex flex-col gap-6 py-10`}>
        <div className="flex flex-col items-start justify-between gap-4 md:flex-row md:items-center">
          <Logo />
          <nav aria-label={f.legalAria} className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <a href={LEGAL.terms} className={link}>
              {f.links.terms}
            </a>
            <a href={LEGAL.privacy} className={link}>
              {f.links.privacy}
            </a>
            <a href={LEGAL.guidelines} className={link}>
              {f.links.guidelines}
            </a>
            <a href="/ambassadors" className={link}>
              {f.links.ambassadors}
            </a>
            {SOCIALS.instagram && (
              <a href={SOCIALS.instagram} rel="noopener noreferrer" target="_blank" className={`${link} gap-1.5`}>
                <InstagramIcon className="size-4" />
                {f.links.instagram}
              </a>
            )}
            {SOCIALS.tiktok && (
              <a href={SOCIALS.tiktok} rel="noopener noreferrer" target="_blank" className={`${link} gap-1.5`}>
                <TikTokIcon className="size-4" />
                {f.links.tiktok}
              </a>
            )}
          </nav>
        </div>
        <p className="max-w-3xl text-xs leading-relaxed text-muted">
          © {new Date().getFullYear()} Kupeed. {f.disclaimer}
        </p>
      </div>
    </footer>
  );
}
