import type { CSSProperties } from "react";
import { landing } from "@campus/shared/landing-copy";
import { BadgeCheckIcon, HeartIcon, SparkleIcon, XIcon } from "./icons";

/**
 * The tilted phone in the hero: plain HTML, CSS and SVG. The person shown is an illustration, not a real student.
 * Its parts float in one after another at first paint (CSS), and on a desktop the whole phone leans toward the cursor (GSAP).
 */
export function PhoneMockup() {
  const m = landing.hero.mock;
  const i = (n: number) => ({ "--i": n }) as CSSProperties;
  return (
    <div role="img" aria-label={m.aria} className="relative mx-auto w-[260px] sm:w-[300px]">
      <SparkleIcon className="absolute -top-4 -left-8 size-8 text-sunny" />
      <HeartIcon className="absolute top-24 -right-6 size-6 rotate-12 text-coral" />
      <div className="rotate-[4deg] rounded-[40px] border-[5px] border-indigo bg-cream p-3 shadow-lifted">
        <p className="intro font-display px-1 pt-1 text-sm font-bold text-indigo" style={i(3)}>{m.count}</p>
        <div className="intro mx-1 mt-1.5 flex gap-1" aria-hidden style={i(4)}>
          <span className="h-1 flex-1 rounded-full bg-coral" />
          <span className="h-1 flex-1 rounded-full bg-outline" />
          <span className="h-1 flex-1 rounded-full bg-outline" />
        </div>
        <div className="intro mt-3 overflow-hidden rounded-[26px] bg-card shadow-soft" style={i(5)}>
          <div className="relative h-56 bg-sunny sm:h-64">
            <span className="absolute top-3 left-3 flex items-center gap-1 rounded-full bg-cream px-2.5 py-1 text-[11px] font-bold text-ink-fixed">
              <BadgeCheckIcon className="size-4 text-mint" />
              {m.verified}
            </span>
            <svg viewBox="0 0 110 150" className="absolute inset-x-0 bottom-0 mx-auto h-[88%]" aria-hidden>
              <rect x="18" y="74" width="74" height="80" rx="34" fill="#2EC4A6" />
              <circle cx="55" cy="46" r="28" fill="#8D5A3B" />
              <path d="M26 50 C20 14 90 14 84 50 C84 34 26 34 26 50Z" fill="#2D2A6E" />
              <circle cx="26" cy="54" r="9" fill="#2D2A6E" />
              <circle cx="84" cy="54" r="9" fill="#2D2A6E" />
              <circle cx="46" cy="50" r="3" fill="#1E1B4B" />
              <circle cx="64" cy="50" r="3" fill="#1E1B4B" />
              <path d="M48 60 Q55 66 62 60" stroke="#1E1B4B" strokeWidth="3" fill="none" strokeLinecap="round" />
            </svg>
          </div>
          <div className="flex flex-col gap-1.5 p-3.5">
            <p className="font-display text-lg leading-tight font-bold text-indigo">{m.name}</p>
            <p className="text-xs text-muted">{m.detail}</p>
            <ul className="flex flex-wrap gap-1.5">
              {m.chips.map((chip, i) => (
                <li key={chip} className={`rounded-lg px-2.5 py-1 text-[11px] font-bold text-ink-fixed ${i === 0 ? "bg-sunny" : "bg-sunny-tint"}`}>
                  {chip}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="intro mt-3 mb-1 flex items-center justify-center gap-6" aria-hidden style={i(7)}>
          <span className="flex size-12 items-center justify-center rounded-full bg-cream text-indigo ring-[3px] ring-indigo">
            <XIcon className="size-5" />
          </span>
          <span className="flex size-12 items-center justify-center rounded-full bg-coral text-ink-fixed shadow-chunky-coral">
            <HeartIcon className="size-5" />
          </span>
        </div>
      </div>
    </div>
  );
}
