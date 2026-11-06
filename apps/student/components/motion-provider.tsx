"use client";

import type { ReactNode } from "react";
import { MotionConfig } from "motion/react";

/**
 * Sets the defaults for every animation made with `motion`.
 *
 * `reducedMotion="user"` follows the device's "reduce motion" setting: movement (position,
 * scale, rotation) is switched off while opacity changes still play. That is the
 * "simple fade" fallback, applied everywhere at once instead of case by case.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.2, ease: "easeOut" }}>
      {children}
    </MotionConfig>
  );
}
