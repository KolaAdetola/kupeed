import type { CSSProperties } from "react";

/**
 * Splits a heading into words AT BUILD TIME (no JavaScript, no layout shift).
 *  - `rise`: each word gets an index, so CSS can lift the words in one after another at first paint (the hero).
 *  - `mask`: each word sits in an overflow-hidden slot, so GSAP can slide it up out of the line (data-mask-inner).
 * The words stay ordinary inline text, so screen readers and crawlers read the heading as one sentence.
 */
export function SplitWords({ text, variant }: { text: string; variant: "rise" | "mask" }) {
  const words = text.split(" ");
  return (
    <>
      {words.map((word, i) => (
        <span key={`${word}-${i}`}>
          {variant === "mask" ? (
            <span className="inline-block overflow-hidden pb-[0.14em] align-bottom">
              <span data-mask-inner className="inline-block">
                {word}
              </span>
            </span>
          ) : (
            <span className="word-rise inline-block" style={{ "--i": i } as CSSProperties}>
              {word}
            </span>
          )}
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </>
  );
}
