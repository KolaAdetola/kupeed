"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { copy, type PartOfDay } from "@campus/shared";
import { haptic } from "@/lib/motion";

const c = copy.today.caught;

// Same three brand colours as the match celebration: coral, sunny, mint.
const CONFETTI_COLORS = ["#FF6B57", "#FFC94D", "#2EC4A6"];

const SKY: Record<PartOfDay, string> = { morning: "fill-coral-tint", afternoon: "fill-mint-tint", night: "fill-indigo" };
const HILL: Record<PartOfDay, string> = { morning: "fill-mint", afternoon: "fill-mint", night: "fill-indigo-soft" };
const STARS: [number, number][] = [[30, 30], [70, 62], [112, 24], [150, 54], [186, 22], [222, 80], [276, 28], [296, 70], [52, 96]];

/** A tap target inside the SVG that works with a keyboard too. */
function Hotspot({ label, onActivate, children }: { label: string; onActivate: (el: SVGGElement) => void; children: ReactNode }) {
  const onKey = (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onActivate(e.currentTarget);
    }
  };
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={label}
      className="cursor-pointer"
      onClick={(e) => onActivate(e.currentTarget)}
      onKeyDown={onKey}
    >
      {children}
    </g>
  );
}

/** The sun, or at night the moon, with a face that can wink. */
function SkyFace({ night, wink }: { night: boolean; wink: boolean }) {
  return (
    <g>
      <circle r={night ? 24 : 28} className={night ? "fill-cream" : "fill-sunny"} />
      {!night && <circle r="40" className="fill-sunny opacity-30" />}
      <circle cx="-9" cy="-3" r="2.8" className="fill-ink-fixed" />
      {wink ? (
        <path d="M4 -3 q5 -4 10 0" className="stroke-ink-fixed" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      ) : (
        <circle cx="9" cy="-3" r="2.8" className="fill-ink-fixed" />
      )}
      <path d="M-8 8 Q0 15 8 8" className="stroke-ink-fixed" strokeWidth="2.6" fill="none" strokeLinecap="round" />
    </g>
  );
}

function SparkleShape() {
  return <path d="M0 -11 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" className="fill-sunny" />;
}

/**
 * The picture on the "all caught up" screen. It changes with the time of day, and there are three
 * things to tap: the sun (or moon) winks, the student rolls over and says something, and the
 * sparkles pop a few bits of confetti. All of it is plain SVG and CSS, and sits still with
 * "reduce motion" on (the confetti is skipped too).
 */
export function CaughtUpScene({ part }: { part: PartOfDay }) {
  const night = part === "night";
  const [wink, setWink] = useState(false);
  const [rolls, setRolls] = useState(0);
  const [line, setLine] = useState<string | null>(null);
  const lastLine = useRef(-1);
  const timers = useRef<number[]>([]);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  function onSky() {
    haptic(10);
    setWink(true);
    later(() => setWink(false), 700);
  }

  function onCharacter() {
    haptic(10);
    setRolls((n) => n + 1);
    // A random line, never the same one twice in a row.
    let i = Math.floor(Math.random() * c.lines.length);
    if (i === lastLine.current) i = (i + 1) % c.lines.length;
    lastLine.current = i;
    setLine(c.lines[i]);
    timers.current.forEach(window.clearTimeout);
    timers.current = [];
    later(() => setLine(null), 3200);
  }

  async function onSparkle(el: SVGGElement) {
    haptic(10);
    const r = el.getBoundingClientRect();
    const { default: confetti } = await import("canvas-confetti");
    confetti({
      particleCount: 18,
      spread: 70,
      startVelocity: 18,
      ticks: 70,
      scalar: 0.7,
      gravity: 0.9,
      colors: CONFETTI_COLORS,
      origin: { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight },
      disableForReducedMotion: true,
    });
  }

  return (
    <div className="relative h-64 w-full overflow-hidden rounded-[36px]">
      <svg viewBox="0 0 320 220" preserveAspectRatio="xMidYMid slice" className="size-full" role="img" aria-label={c.scene[part]}>
        <rect width="320" height="220" className={SKY[part]} />

        {night &&
          STARS.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 2.2 : 1.5} className="scene-star fill-cream" style={{ animationDelay: `${(i * 0.37) % 2.4}s` }} />
          ))}

        {/* Afternoon: two clouds drifting across, one further along than the other. */}
        {part === "afternoon" && (
          <>
            <g className="scene-cloud" style={{ animationDelay: "-12s" }}>
              <g transform="translate(0 44)" className="fill-cream">
                <ellipse cx="0" cy="0" rx="26" ry="10" />
                <ellipse cx="-10" cy="-8" rx="12" ry="10" />
                <ellipse cx="9" cy="-10" rx="15" ry="12" />
              </g>
            </g>
            <g className="scene-cloud" style={{ animationDelay: "-30s" }}>
              <g transform="translate(0 84) scale(0.7)" className="fill-cream opacity-80">
                <ellipse cx="0" cy="0" rx="26" ry="10" />
                <ellipse cx="-10" cy="-8" rx="12" ry="10" />
                <ellipse cx="9" cy="-10" rx="15" ry="12" />
              </g>
            </g>
          </>
        )}

        {/* The sun rises once when you arrive in the morning; the moon sits up high. */}
        <g transform={night ? "translate(248 56)" : part === "morning" ? "translate(246 118)" : "translate(252 54)"}>
          <g className={part === "morning" ? "scene-rise" : undefined}>
            <Hotspot label={c.scene.sun} onActivate={onSky}>
              <motion.g animate={{ scale: wink ? [1, 1.1, 1] : 1 }} transition={{ duration: 0.25 }}>
                <SkyFace night={night} wink={wink} />
              </motion.g>
              <circle r="44" className="fill-transparent" />
            </Hotspot>
          </g>
        </g>

        {/* Ground */}
        <path d="M-10 168 C60 140 140 150 200 160 C250 168 290 150 330 140 L330 230 L-10 230Z" className={HILL[part]} />
        <rect x="-10" y="186" width="340" height="40" className={night ? "fill-indigo-deep" : "fill-mint-deep"} opacity="0.35" />

        {!night &&
          [24, 58, 96, 214, 252, 292].map((x, i) => (
            <g key={x} transform={`translate(${x} ${i % 2 ? 198 : 190})`}>
              <path d="M0 0 q-2 -16 -7 -22 q1 12 3 22z M2 0 q1 -18 6 -24 q0 13 -2 24z" className="scene-grass fill-mint-deep" style={{ animationDelay: `${i * 0.35}s` }} />
            </g>
          ))}

        {/* The student, lying on the grass. Tapping rolls them over. */}
        <g transform="translate(30 96) scale(0.95)">
          <Hotspot label={c.scene.character} onActivate={onCharacter}>
            <motion.g
              animate={{ rotate: rolls * 360 }}
              transition={{ duration: 0.3, ease: "easeInOut" }}
              style={{ transformBox: "fill-box", transformOrigin: "center" }}
            >
              <rect x="40" y="62" width="140" height="44" rx="22" className="fill-coral" />
              <circle cx="196" cy="70" r="28" className="fill-skin" />
              <path d="M170 62 C172 38 224 36 224 62 C216 52 182 52 170 62Z" className="fill-ink-fixed" />
              {night ? (
                <>
                  <path d="M186 74 q4 3 8 0 M200 74 q4 3 8 0" className="stroke-ink-fixed" strokeWidth="3" fill="none" strokeLinecap="round" />
                  <ellipse cx="198" cy="87" rx="3.5" ry="2.5" className="fill-ink-fixed" />
                </>
              ) : (
                <>
                  <circle cx="190" cy="73" r="3" className="fill-ink-fixed" />
                  <circle cx="206" cy="73" r="3" className="fill-ink-fixed" />
                  <path d="M190 84 Q198 91 206 84" className="stroke-ink-fixed" strokeWidth="3" fill="none" strokeLinecap="round" />
                </>
              )}
              <rect x="0" y="80" width="56" height="18" rx="9" className="fill-indigo" />
            </motion.g>
          </Hotspot>
          {night && (
            <g aria-hidden>
              <text x="222" y="38" className="scene-zzz fill-cream font-display" fontSize="18" fontWeight="700">z</text>
              <text x="236" y="22" className="scene-zzz fill-cream font-display" fontSize="13" fontWeight="700" style={{ animationDelay: "1s" }}>z</text>
            </g>
          )}
        </g>

        {/* Sparkles to pop */}
        <g transform="translate(46 54)">
          <Hotspot label={c.scene.sparkle} onActivate={onSparkle}>
            <g className="scene-grass"><SparkleShape /></g>
            <circle r="20" className="fill-transparent" />
          </Hotspot>
        </g>
        <g transform="translate(150 28) scale(0.7)">
          <Hotspot label={c.scene.sparkle} onActivate={onSparkle}>
            <g className="scene-grass" style={{ animationDelay: "0.9s" }}><SparkleShape /></g>
            <circle r="24" className="fill-transparent" />
          </Hotspot>
        </g>
      </svg>

      <AnimatePresence>
        {line && (
          <motion.p
            key={line}
            role="status"
            className="absolute right-4 bottom-4 left-4 rounded-2xl bg-card px-4 py-2.5 text-center text-sm font-semibold text-ink shadow-soft"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            {line}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
