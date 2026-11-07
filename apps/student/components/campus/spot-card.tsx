import { copy, type MeetupSpot } from "@campus/shared";
import { SpotGlyph } from "@/components/meetup/helpers";
import { cx } from "@/components/ui";

const TILES = ["bg-lilac", "bg-sunny-tint", "bg-mint-tint", "bg-coral-tint"];

/** A date spot: an icon tile, the name and tags. A sponsored one says so and shows its deal in coral. */
export function SpotCard({ spot, index, wide = false }: { spot: MeetupSpot; index: number; wide?: boolean }) {
  return (
    <article className={cx("relative flex shrink-0 flex-col gap-2 rounded-3xl bg-card p-3 shadow-soft", wide ? "w-full" : "w-[170px]")}>
      <span className={cx("flex h-20 items-center justify-center rounded-2xl text-ink-fixed", TILES[index % TILES.length])}>
        <SpotGlyph icon={spot.icon} className="size-8" />
      </span>
      {spot.is_sponsored && (
        <span className="absolute top-5 right-5 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-ink-fixed shadow-soft">
          {copy.campus.spots.sponsored}
        </span>
      )}
      <h3 className="font-display text-base leading-tight font-bold text-indigo dark:text-ink">{spot.name}</h3>
      {spot.is_sponsored && spot.deal ? (
        <p className="text-sm font-bold text-coral-text">{spot.deal}</p>
      ) : (
        spot.tags.length > 0 && <p className="text-xs text-muted">{spot.tags.join(" · ")}</p>
      )}
      {wide && spot.description && <p className="text-sm text-muted">{spot.description}</p>}
    </article>
  );
}
