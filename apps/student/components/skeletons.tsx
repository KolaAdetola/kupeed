import { cx } from "@/components/ui";

/** A placeholder block with a shimmer sliding across it (plain CSS, see globals.css). */
function Block({ className }: { className?: string }) {
  return <div className={cx("shimmer rounded-2xl bg-sunk", className)} />;
}

/** Stands in for the daily feed while it loads: same shape as a real card, so nothing jumps when it arrives. */
export function FeedSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-5">
      <span className="sr-only">Loading today’s people</span>
      <div className="flex flex-col gap-3" aria-hidden>
        <Block className="h-7 w-3/5" />
        <Block className="h-1.5 w-full rounded-full" />
      </div>
      <div aria-hidden className="overflow-hidden rounded-[32px] bg-card shadow-lifted">
        <Block className="h-80 rounded-none" />
        <div className="flex flex-col gap-3 p-5">
          <Block className="h-7 w-2/3" />
          <Block className="h-4 w-full" />
          <Block className="h-4 w-4/5" />
        </div>
      </div>
      <div aria-hidden className="flex items-center justify-center gap-6">
        <Block className="size-16 rounded-full" />
        <Block className="h-5 w-16" />
        <Block className="size-20 rounded-full" />
      </div>
    </div>
  );
}

/** Stands in for the matches list while it loads. */
export function MatchesSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-6">
      <span className="sr-only">Loading matches</span>
      <div aria-hidden className="flex gap-4 overflow-hidden">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col items-center gap-2">
            <Block className="size-[72px] rounded-full" />
            <Block className="h-3 w-12" />
          </div>
        ))}
      </div>
      <ul aria-hidden className="flex flex-col gap-1">
        {[0, 1, 2, 3, 4].map((i) => (
          <li key={i} className="flex min-h-16 items-center gap-3 py-2.5">
            <Block className="size-14 shrink-0 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Block className="h-4 w-2/5" />
              <Block className="h-3.5 w-4/5" />
            </div>
            <Block className="h-3 w-8" />
          </li>
        ))}
      </ul>
    </div>
  );
}
