import { MAX_INTERESTS, MAX_PHOTOS, MAX_PROMPTS } from './profile';

/**
 * Profile strength: how complete a student's OWN profile is. Only they ever see it.
 * It says nothing about how others react, and it does not change how often they are shown.
 * Pure function, so it is trivial to test and reuse.
 */

export type StrengthPart = 'photos' | 'prompts' | 'stickers' | 'intent';

/** Points per part. They add up to 100. */
export const STRENGTH_WEIGHTS: Record<StrengthPart, number> = { photos: 40, prompts: 30, stickers: 20, intent: 10 };

/** How many it takes to earn a part in full. Photos: 4 of a possible 6. Stickers: 5 of a possible 8. */
export const STRENGTH_TARGETS = { photos: 4, prompts: MAX_PROMPTS, stickers: 5 } as const;

export interface StrengthInput {
  photos: number;
  prompts: number;
  stickers: number;
  hasIntent: boolean;
}

export interface Strength {
  score: number; // 0 to 100
  /** The single action that would add the most, or null when the profile is full. */
  tip: { part: StrengthPart; gain: number; have: number; want: number } | null;
}

function partScore(part: StrengthPart, i: StrengthInput): number {
  const w = STRENGTH_WEIGHTS[part];
  if (part === 'intent') return i.hasIntent ? w : 0;
  const have = Math.min(i[part], STRENGTH_TARGETS[part]);
  return (have / STRENGTH_TARGETS[part]) * w;
}

export function profileStrength(i: StrengthInput): Strength {
  const input: StrengthInput = {
    photos: Math.min(i.photos, MAX_PHOTOS),
    prompts: Math.min(i.prompts, MAX_PROMPTS),
    stickers: Math.min(i.stickers, MAX_INTERESTS),
    hasIntent: i.hasIntent,
  };
  const parts = Object.keys(STRENGTH_WEIGHTS) as StrengthPart[];
  const score = Math.round(parts.reduce((s, p) => s + partScore(p, input), 0));

  // The tip is the one step that gains the most: adding a single photo, prompt or sticker (or the intent).
  let best: Strength['tip'] = null;
  for (const part of parts) {
    const gain =
      part === 'intent'
        ? input.hasIntent ? 0 : STRENGTH_WEIGHTS.intent
        : input[part] >= STRENGTH_TARGETS[part] ? 0 : STRENGTH_WEIGHTS[part] / STRENGTH_TARGETS[part];
    if (gain > 0 && (!best || gain > best.gain)) {
      best = {
        part,
        gain: Math.round(gain),
        have: part === 'intent' ? 0 : input[part],
        want: part === 'intent' ? 1 : STRENGTH_TARGETS[part],
      };
    }
  }
  return { score, tip: best };
}
