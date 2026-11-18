import Link from "next/link";
import { Camera } from "lucide-react";
import { copy } from "@campus/shared";
import { buttonClass } from "@/components/ui";

const c = copy.photoGate;

/** A generic silhouette: never a real person, and no counts. Drawn in the theme's muted colour, then blurred. */
function Silhouette() {
  return (
    <svg viewBox="0 0 120 150" className="h-3/5 w-auto text-muted" fill="currentColor" aria-hidden>
      <circle cx="60" cy="52" r="28" />
      <path d="M12 150c0-30 21-52 48-52s48 22 48 52z" />
    </svg>
  );
}

/**
 * Today while a student has no photo: three blurred placeholder cards and, over them, the card that says why and opens the
 * photo step. The glow pulses gently (CSS, ~1.5s); with reduced motion it's a static highlight.
 */
export function PhotoLocked() {
  const tilt = ["-rotate-6 -translate-x-6", "rotate-3 translate-x-5", "-rotate-1"];
  return (
    <div className="relative flex min-h-[560px] flex-col items-center justify-center pt-2">
      <div aria-hidden className="absolute inset-x-6 top-4 bottom-10">
        {tilt.map((t, i) => (
          <div key={i} className={`absolute inset-0 flex items-end justify-center overflow-hidden rounded-[32px] bg-card shadow-soft ring-1 ring-line ${t}`}>
            <div className="flex size-full items-end justify-center bg-sunk blur-md">
              <Silhouette />
            </div>
          </div>
        ))}
      </div>
      <p className="sr-only">{c.placeholder}</p>

      <section aria-labelledby="photo-gate-title" className="gate-glow relative mx-2 flex flex-col gap-3 rounded-3xl bg-card p-6 text-center shadow-lifted">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-coral-tint text-ink-fixed">
          <Camera aria-hidden className="size-7" />
        </span>
        <h1 id="photo-gate-title" className="font-display text-2xl leading-tight font-bold text-indigo dark:text-ink">
          {c.title}
        </h1>
        <p className="text-muted">{c.body}</p>
        <Link href="/me/edit?section=photos" className={buttonClass("primary", "mt-1")}>
          {c.add}
        </Link>
      </section>
    </div>
  );
}

/** While a photo waits for review: picks still come, but nobody sees you yet. */
export function PhotoPendingNote() {
  return <p role="status" className="mb-4 rounded-2xl bg-sunny-tint px-4 py-3 text-sm font-semibold text-ink-fixed">{c.pending}</p>;
}
