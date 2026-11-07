"use client";

import { copy, type Banner as BannerValue, type BannerTheme } from "@campus/shared";
import { useSignedUrls } from "@/lib/use-signed-urls";
import { cx } from "@/components/ui";

/**
 * The four built-in banners: small inline SVG, so they show instantly and download nothing. Each draws
 * its own background (a huge rect behind the 400x600 art), so with preserveAspectRatio "slice" the
 * picture always fills whatever box it's put in. The art keeps the same colours in light and dark
 * mode on purpose: it's a picture, like a photo. (The share image copies this very SVG.)
 */
const BG = <rect x="-600" y="-900" width="1600" height="2400" />;

function Svg({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 400 600" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" aria-hidden>
      {children}
    </svg>
  );
}

const Sparkle = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <path transform={`translate(${x} ${y}) scale(${s})`} d="M0 -10 l2.6 7.4 7.4 2.6 -7.4 2.6 -2.6 7.4 -2.6 -7.4 -7.4 -2.6 7.4 -2.6z" className="fill-sunny" />
);

const HEART = "M0 24 C-18 10 -22 -6 -10 -12 C-2 -16 0 -8 0 -6 C0 -8 2 -16 10 -12 C22 -6 18 10 0 24Z";

function CampusDoodles() {
  return (
    <Svg>
      <g className="fill-coral">{BG}</g>
      <g fill="none" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" className="stroke-cream" opacity="0.55">
        {/* book */}
        <g transform="translate(40 90) rotate(-14)"><path d="M0 4 H26 V50 H0Z M26 4 H52 V50 H26Z" /><path d="M8 18 H18 M34 18 H44" /></g>
        {/* coffee cup */}
        <g transform="translate(280 60) rotate(10)"><path d="M0 8 H46 V34 C46 52 0 52 0 34Z" /><path d="M46 14 C62 14 62 34 46 34" /><path d="M12 -4 q4 -8 0 -14 M28 -4 q4 -8 0 -14" /></g>
        {/* hostel key */}
        <g transform="translate(250 270) rotate(38)"><circle cx="14" cy="14" r="14" /><path d="M28 14 H80 M60 14 V28 M72 14 V26" /></g>
        {/* study lamp */}
        <g transform="translate(50 330) rotate(-8)"><path d="M10 60 H50 M30 60 V30 L52 4 L24 -8" /><path d="M14 -10 L40 -16 L50 6 L26 14Z" /></g>
        {/* hearts */}
        <path transform="translate(90 200) rotate(-12) scale(1.3)" d={HEART} />
        <path transform="translate(310 430) rotate(14)" d={HEART} />
        <path d="M120 470 q12 -14 24 0 t24 0 t24 0" />
        <path d="M330 190 l12 12 m0 -12 l-12 12" />
      </g>
      <Sparkle x={200} y={120} s={1.2} />
      <Sparkle x={350} y={330} />
      <Sparkle x={130} y={400} s={0.9} />
      <Sparkle x={36} y={250} s={0.7} />
    </Svg>
  );
}

function NightSky() {
  const stars: [number, number, number][] = [[40, 60, 2], [110, 130, 1.6], [190, 50, 2.4], [260, 150, 1.6], [60, 230, 1.6], [350, 250, 1.8], [20, 340, 2], [370, 380, 1.6], [150, 470, 1.8], [250, 500, 1.6], [90, 540, 2], [330, 520, 1.8], [220, 90, 1.4], [300, 330, 1.4]];
  // The dotted heart-shaped constellation in the middle.
  const heart: [number, number][] = [[200, 360], [150, 305], [140, 270], [165, 245], [200, 270], [235, 245], [260, 270], [250, 305]];
  return (
    <Svg>
      <g className="fill-indigo-deep">{BG}</g>
      {stars.map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r} className="fill-cream" opacity={0.5 + (i % 3) * 0.25} />
      ))}
      <path d="M330 56 a40 40 0 1 0 26 74 a32 32 0 1 1 -26 -74z" className="fill-sunny" />
      <polyline points={[...heart, heart[0]].map((p) => p.join(",")).join(" ")} fill="none" strokeWidth="2" strokeDasharray="2 7" strokeLinecap="round" className="stroke-cream" opacity="0.6" />
      {heart.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="3.4" className="fill-cream" />
      ))}
      <Sparkle x={70} y={150} s={0.8} />
      <Sparkle x={320} y={440} s={0.7} />
    </Svg>
  );
}

function SunsetGrass() {
  const bird = "M0 0 q7 -9 14 0 q7 -9 14 0";
  return (
    <Svg>
      <g className="fill-coral-tint">{BG}</g>
      <rect x="-600" y="-900" width="1600" height="1100" className="fill-sunny-tint" />
      <circle cx="210" cy="330" r="150" className="fill-coral" opacity="0.18" />
      <circle cx="210" cy="330" r="112" className="fill-coral" />
      <path d="M-20 400 C60 350 150 385 230 365 C310 345 370 372 430 352 L430 700 L-20 700Z" className="fill-mint-deep" />
      <path d="M-20 450 C90 410 170 445 260 428 C340 412 390 432 430 420 L430 700 L-20 700Z" className="fill-mint" />
      <g fill="none" strokeWidth="3" strokeLinecap="round" className="stroke-ink-fixed" opacity="0.7">
        <path transform="translate(70 150)" d={bird} />
        <path transform="translate(300 110) scale(0.8)" d={bird} />
      </g>
    </Svg>
  );
}

const PILLS: { x: number; y: number; r: number; w: number; fill: string }[] = [
  { x: 26, y: 70, r: -9, w: 132, fill: "fill-sunny" },
  { x: 214, y: 50, r: 7, w: 162, fill: "fill-mint-tint" },
  { x: 40, y: 170, r: 6, w: 118, fill: "fill-coral-tint" },
  { x: 190, y: 160, r: -6, w: 150, fill: "fill-lilac" },
  { x: 24, y: 270, r: -5, w: 190, fill: "fill-mint" },
  { x: 250, y: 270, r: 9, w: 128, fill: "fill-sunny-tint" },
];

function StickerWall() {
  const words = copy.profileView.banner.wall;
  return (
    <Svg>
      <g className="fill-cream">{BG}</g>
      {PILLS.map((p, i) => (
        <g key={i} transform={`translate(${p.x} ${p.y}) rotate(${p.r})`}>
          <rect width={p.w} height="48" rx="24" className={p.fill} />
          <text x={p.w / 2} y="31" textAnchor="middle" fontSize="17" fontWeight="700" className="fill-ink-fixed font-display">
            {words[i]}
          </text>
        </g>
      ))}
      <path transform="translate(200 420) rotate(-10) scale(2.6)" d={HEART} className="fill-coral" />
      <Sparkle x={60} y={440} />
      <Sparkle x={340} y={500} s={0.8} />
      <Sparkle x={330} y={380} s={0.6} />
    </Svg>
  );
}

const ART: Record<BannerTheme, () => React.JSX.Element> = {
  campus_doodles: CampusDoodles,
  night_sky: NightSky,
  sunset_grass: SunsetGrass,
  sticker_wall: StickerWall,
};

export function isTheme(v: string): v is BannerTheme {
  return v in ART;
}

/** A built-in banner. Give it a position (relative or absolute) and a size: its art fills it. */
export function ThemeBanner({ theme, className }: { theme: BannerTheme; className?: string }) {
  const Art = ART[theme] ?? CampusDoodles;
  return (
    <div data-banner-art className={cx("overflow-hidden bg-coral", className)}>
      <Art />
    </div>
  );
}

/**
 * A student's banner: their chosen theme, or their own photo. Give it a position (relative or absolute)
 * and a size. A photo shows the default theme's colour until it has loaded.
 */
export function Banner({ banner, className }: { banner: BannerValue | null | undefined; className?: string }) {
  const isPhoto = banner?.kind === "photo";
  const urls = useSignedUrls([isPhoto ? banner.value : null]);
  const src = isPhoto ? urls[banner.value] : undefined;

  if (isPhoto) {
    return (
      <div className={cx("overflow-hidden bg-coral", className)}>
        {src && (
          // Signed URLs change hourly, so plain <img> beats the image optimiser here.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="absolute inset-0 size-full object-cover" />
        )}
      </div>
    );
  }
  const value = banner?.value ?? "campus_doodles";
  return <ThemeBanner theme={isTheme(value) ? value : "campus_doodles"} className={className} />;
}

export const bannerThemeLabel = (t: BannerTheme) => copy.profileView.banner.themes[t];
