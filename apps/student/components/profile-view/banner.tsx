"use client";

import { copy, type Banner as BannerValue, type BannerTheme } from "@campus/shared";
import { useSignedUrls } from "@/lib/use-signed-urls";
import { cx } from "@/components/ui";

/**
 * The four built-in banners. Plain SVG over a CSS gradient, so each is a few hundred bytes and
 * nothing is downloaded. The art uses the same colours in light and dark mode on purpose:
 * it's a picture, like a photo would be.
 */
function Doodles() {
  return (
    <svg viewBox="0 0 400 600" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" aria-hidden>
      <g fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" className="stroke-coral">
        {/* book */}
        <g transform="translate(46 70) rotate(-12)"><rect width="58" height="44" rx="6" /><path d="M29 0 V44" /></g>
        {/* graduation cap */}
        <g transform="translate(250 54) rotate(8)"><path d="M0 22 L40 4 L80 22 L40 40Z" /><path d="M16 30 V46 C30 56 52 56 64 46 V30" /></g>
        {/* pencil */}
        <g transform="translate(300 250) rotate(40)"><rect width="16" height="70" rx="3" /><path d="M0 70 L8 86 L16 70" /></g>
        {/* lightbulb */}
        <g transform="translate(40 280)"><path d="M20 38 C-4 22 8 0 26 0 C46 0 56 22 32 38 V50 H20Z" /><path d="M20 60 H32" /></g>
        {/* heart */}
        <path d="M120 190 c-14 -12 -24 -22 -14 -34 c8 -8 18 -4 14 6 c-4 -10 8 -14 14 -6 c10 12 0 22 -14 34z" className="stroke-coral-deep" />
        {/* lightning */}
        <path d="M330 420 l-20 34 h18 l-10 30 28 -40 h-18z" className="stroke-sunny-deep" />
        {/* coffee */}
        <g transform="translate(70 440)"><path d="M0 0 H50 V30 C50 46 0 46 0 30Z" /><path d="M50 8 C66 8 66 28 50 28" /></g>
        <circle cx="200" cy="330" r="14" className="stroke-mint-deep" />
        <path d="M160 480 l14 14 m0 -14 l-14 14" className="stroke-mint-deep" />
        <path d="M260 530 q10 -16 20 0 t20 0 t20 0" className="stroke-coral" />
      </g>
      <g className="fill-sunny">
        <path d="M200 120 l6 16 16 6 -16 6 -6 16 -6 -16 -16 -6 16 -6z" />
        <path d="M340 340 l4 11 11 4 -11 4 -4 11 -4 -11 -11 -4 11 -4z" />
        <path d="M120 380 l4 11 11 4 -11 4 -4 11 -4 -11 -11 -4 11 -4z" />
      </g>
    </svg>
  );
}

function Night() {
  const stars: [number, number, number][] = [[40, 60, 2], [110, 130, 1.6], [190, 50, 2.4], [260, 120, 1.6], [340, 70, 2], [70, 230, 1.6], [150, 280, 2.2], [300, 250, 1.8], [370, 190, 1.6], [220, 200, 1.4], [30, 340, 2], [330, 360, 1.8]];
  return (
    <svg viewBox="0 0 400 600" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" aria-hidden>
      {stars.map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r} className="fill-cream" opacity={0.55 + (i % 3) * 0.2} />
      ))}
      <path d="M310 90 a42 42 0 1 0 28 76 a34 34 0 1 1 -28 -76z" className="fill-sunny" />
      <path d="M60 170 l5 13 13 5 -13 5 -5 13 -5 -13 -13 -5 13 -5z" className="fill-lilac" />
      <path d="M-10 470 C80 420 160 450 240 430 C320 410 380 430 420 420 L420 620 L-10 620Z" className="fill-indigo-deep" opacity="0.6" />
    </svg>
  );
}

function Sunset() {
  return (
    <svg viewBox="0 0 400 600" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" aria-hidden>
      <circle cx="200" cy="330" r="82" className="fill-sunny" />
      <circle cx="200" cy="330" r="112" className="fill-sunny" opacity="0.25" />
      <path d="M-10 400 C70 350 150 380 220 360 C300 340 360 370 420 350 L420 620 L-10 620Z" className="fill-mint-deep" />
      <path d="M-10 450 C90 410 170 440 250 425 C330 410 380 430 420 420 L420 620 L-10 620Z" className="fill-mint" />
      <g className="fill-mint-deep">
        {[30, 70, 120, 280, 330, 372].map((x, i) => (
          <path key={x} transform={`translate(${x} ${500 + (i % 2) * 24})`} d="M0 0 q-3 -22 -10 -32 q2 18 4 32z M3 0 q2 -26 9 -36 q1 20 -3 36z" />
        ))}
      </g>
    </svg>
  );
}

function StickerWall() {
  return (
    <svg viewBox="0 0 400 600" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" aria-hidden>
      <g transform="translate(40 60) rotate(-10)"><rect width="96" height="96" rx="26" className="fill-coral" /><path d="M48 70 C20 52 22 34 36 30 C44 28 48 34 48 38 C48 34 52 28 60 30 C74 34 76 52 48 70Z" className="fill-cream" /></g>
      <g transform="translate(230 40) rotate(12)"><circle cx="50" cy="50" r="50" className="fill-mint" /><circle cx="34" cy="42" r="5" className="fill-ink-fixed" /><circle cx="66" cy="42" r="5" className="fill-ink-fixed" /><path d="M32 62 Q50 78 68 62" className="stroke-ink-fixed" strokeWidth="5" fill="none" strokeLinecap="round" /></g>
      <g transform="translate(300 220) rotate(-8)"><path d="M40 0 l12 28 30 4 -22 20 6 30 -26 -15 -26 15 6 -30 -22 -20 30 -4z" className="fill-sunny" /></g>
      <g transform="translate(30 230) rotate(8)"><rect width="150" height="56" rx="28" className="fill-indigo" /><circle cx="30" cy="28" r="9" className="fill-sunny" /><rect x="52" y="22" width="76" height="12" rx="6" className="fill-lilac" /></g>
      <g transform="translate(60 350) rotate(-6)"><path d="M10 40 A40 40 0 0 1 90 40 Z" className="fill-coral" /><path d="M10 40 A40 40 0 0 1 90 40" className="stroke-sunny" strokeWidth="10" fill="none" /><rect x="10" y="40" width="80" height="14" rx="7" className="fill-cream" /></g>
      <g transform="translate(220 340) rotate(10)"><rect width="110" height="110" rx="30" className="fill-sunny" /><path d="M30 56 L48 74 L82 36" className="stroke-ink-fixed" strokeWidth="10" fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>
      <g transform="translate(250 480) rotate(-12)"><rect width="100" height="56" rx="28" className="fill-mint" /><circle cx="72" cy="28" r="14" className="fill-cream" /></g>
      <g transform="translate(40 480) rotate(6)"><path d="M0 40 q40 -60 80 0 q-40 -20 -80 0z" className="fill-coral-deep" /><circle cx="40" cy="46" r="16" className="fill-sunny" /></g>
    </svg>
  );
}

const THEME_BG: Record<BannerTheme, string> = {
  campus: "bg-coral-tint",
  night: "bg-linear-to-b from-indigo-deep to-indigo-soft",
  sunset: "bg-linear-to-b from-indigo-soft via-coral to-sunny",
  stickers: "bg-lilac",
};
const THEME_ART: Record<BannerTheme, () => React.JSX.Element> = { campus: Doodles, night: Night, sunset: Sunset, stickers: StickerWall };

/** A built-in banner. Give it a position (relative or absolute) and a size: its art fills it. */
export function ThemeBanner({ theme, className }: { theme: BannerTheme; className?: string }) {
  const Art = THEME_ART[theme] ?? Doodles;
  return (
    <div className={cx("overflow-hidden", THEME_BG[theme] ?? THEME_BG.campus, className)}>
      <Art />
    </div>
  );
}

/** A student's banner: their chosen theme, or their own photo. Give it a position (relative or absolute) and a size. */
export function Banner({ banner, className }: { banner: BannerValue | null | undefined; className?: string }) {
  const isPhoto = banner?.kind === "photo";
  const urls = useSignedUrls([isPhoto ? banner.value : null]);
  const src = isPhoto ? urls[banner.value] : undefined;

  if (isPhoto) {
    return (
      <div className={cx("overflow-hidden bg-sunk", className)}>
        {src && (
          // Signed URLs change hourly, so plain <img> beats the image optimiser here.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="absolute inset-0 size-full object-cover" />
        )}
      </div>
    );
  }
  const theme = (banner?.value ?? "campus") as BannerTheme;
  return <ThemeBanner theme={theme in THEME_BG ? theme : "campus"} className={className} />;
}

export const bannerThemeLabel = (t: BannerTheme) => copy.profileView.banner.themes[t];
