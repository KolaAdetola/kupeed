import { eventBadge, type CampusEvent } from "@campus/shared";
import { Heart } from "@/components/illustrations";
import { cx } from "@/components/ui";

// Where each sticker word sits on the cover, so the same event always looks the same.
const SPOTS = [
  "top-3 left-20 -rotate-6 bg-white text-ink-fixed",
  "top-2 right-3 rotate-3 bg-indigo text-cream",
  "bottom-4 left-5 -rotate-3 bg-coral text-ink-fixed",
  "bottom-3 right-6 rotate-2 bg-mint-tint text-ink-fixed",
];

/** The sticker-style cover of an event: bright words on sunny yellow, with a white date badge top-left. */
export function EventCover({ event, className, showBadge = true }: { event: Pick<CampusEvent, "stickers" | "starts_at">; className?: string; showBadge?: boolean }) {
  const badge = eventBadge(event.starts_at);
  return (
    <div aria-hidden className={cx("relative overflow-hidden bg-sunny", className)}>
      <Heart className="absolute top-12 left-1/2 size-6" />
      {event.stickers.slice(0, 4).map((word, i) => (
        <span
          key={word}
          className={cx("font-display absolute rounded-xl px-3 py-1.5 text-sm font-semibold whitespace-nowrap shadow-soft", SPOTS[i])}
        >
          {word}
        </span>
      ))}
      {showBadge && (
      <div className="absolute top-3 left-3 flex w-12 flex-col items-center rounded-xl bg-white px-1 py-1 text-ink-fixed shadow-soft">
        <span className="text-[10px] leading-none font-bold">{badge.day}</span>
        <span className="font-display text-xl leading-tight font-bold">{badge.date}</span>
      </div>
      )}
    </div>
  );
}
