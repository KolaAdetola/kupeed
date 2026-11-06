/**
 * Motion rules for the student app:
 *  - animate only transform (x, y, scale, rotate) and opacity, so it stays on the GPU
 *  - UI transitions stay under UI_MAX_S; the match celebration is the one deliberate exception
 *  - respect prefers-reduced-motion (MotionProvider, plus the rules in globals.css)
 *  - never animate safety, report or verification-rejected screens
 */
import { useReducedMotion } from "motion/react";

export const UI_MAX_S = 0.3;

/**
 * The starting pose for an entrance.
 *
 * With "reduce motion" on, `motion` stops animating transforms but still applies their end values
 * straight away, so an element that starts off to the side, tilted or scaled would visibly teleport
 * while it fades in. Using this, an entrance starts from its resting pose and only fades:
 *
 *   initial={{ opacity: 0, ...pose({ y: 14 }, { y: 0 }) }}
 *
 * `start` is what normal motion begins from; `rest` is where it ends up.
 */
export function usePose() {
  const reduce = !!useReducedMotion();
  return { reduce, pose: <A, B>(start: A, rest: B): A | B => (reduce ? rest : start) };
}

/** A short buzz on phones that support it. Call from a tap handler (browsers require a user gesture). */
export function haptic(ms = 15) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not supported, or blocked: nothing to do */
  }
}

export const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
