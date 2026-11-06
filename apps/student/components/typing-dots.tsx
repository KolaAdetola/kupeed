import { copy } from "@campus/shared";

/**
 * The three-dot "typing…" bubble. The bouncing is plain CSS (see .typing-dot in globals.css),
 * transform and opacity only, and it holds still under "reduce motion".
 * A screen reader hears "{name} is typing" once, not a stream of animation.
 */
export function TypingDots({ name }: { name: string }) {
  return (
    <div role="status" className="flex items-start">
      <span className="sr-only">{copy.chat.typing(name)}</span>
      <span aria-hidden className="flex items-center gap-1.5 rounded-3xl rounded-bl-lg bg-card px-4 py-3.5 shadow-soft">
        {[0, 1, 2].map((i) => (
          <span key={i} className="typing-dot size-2 rounded-full bg-muted" style={{ animationDelay: `${i * 0.15}s` }} />
        ))}
      </span>
    </div>
  );
}
