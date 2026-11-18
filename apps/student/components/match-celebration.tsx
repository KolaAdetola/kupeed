"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { copy, markInstallMoment, markPushMoment, type ProfileCard } from "@campus/shared";
import { ProfilePhoto } from "@/components/profile-photo";
import { usePose } from "@/lib/motion";
import { buttonClass } from "@/components/ui";
import { Character, Heart } from "@/components/illustrations";

const CONFETTI_COLORS = ["#FF6B57", "#FFC94D", "#2EC4A6"]; // coral, sunny, mint

/** The beat of the sequence, in seconds. It plays once and lasts about 1.5s. */
const AT = { arrow: 0.25, hit: 0.7, text: 0.85, actions: 1.15 };

/** An arrow pointing right: cream shaft, sunny head, coral feathers. */
export function Arrow({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 150 28" className={className} aria-hidden>
      <path d="M14 14 H124" stroke="#FFF8F0" strokeWidth="4" strokeLinecap="round" />
      <path d="M146 14 L123 4.5 V23.5 Z" fill="#FFC94D" stroke="#FFC94D" strokeWidth="2" strokeLinejoin="round" />
      <path d="M15 14 L5 5 M15 14 L5 23 M27 14 L17 5 M27 14 L17 23" stroke="#FF6B57" strokeWidth="3.4" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/**
 * Full-screen "Kupeed struck!". One sequence, once:
 *   1. the two photos slide in from the sides and meet
 *   2. an arrow flies across and pierces the logo heart
 *   3. the heart pops and confetti bursts from it (coral, sunny, mint)
 *   4. the words, then the buttons, fade up
 * With "reduce motion" on, nothing moves: the same things simply fade in together.
 */
export function MatchCelebration({
  other,
  matchId,
  onClose,
  text,
}: {
  other: ProfileCard;
  matchId: string;
  onClose: () => void;
  /** Different words for the same moment (Couples mode). Left out, it says "Kupeed struck" for a new match. */
  text?: { title: string; body: string; action: string; href: string; close: string };
}) {
  const reduce = useReducedMotion();
  const { pose } = usePose();
  /** Under reduced motion every delay collapses, so the screen fades in as one. */
  const at = (seconds: number) => (reduce ? 0 : seconds);
  /**
   * A slide from off to the side into its resting place. With "reduce motion" there is no starting
   * offset at all: it's already in place and only fades, so nothing is ever seen jumping.
   */
  const slideIn = (from: { x: number; rotate: number }, to: { x: number; rotate: number }) => ({
    initial: { opacity: 0, ...(reduce ? to : from) },
    animate: { opacity: 1, ...to },
  });

  const closeRef = useRef<HTMLButtonElement>(null);
  const heartRef = useRef<HTMLDivElement>(null);

  // A first match is a good moment to offer notifications (the question appears a few seconds later, never over the confetti).
  useEffect(() => {
    markInstallMoment("match"); // only the first match ever offers it, and only if the app still isn't installed
    markPushMoment();
  }, []);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // The confetti goes off from the heart at the moment the arrow lands.
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const el = heartRef.current;
      if (!el || cancelled) return;
      const box = el.getBoundingClientRect();
      const { default: confetti } = await import("canvas-confetti"); // loaded only when a match happens
      if (cancelled) return;
      confetti({
        particleCount: 80,
        spread: 80,
        startVelocity: 36,
        gravity: 0.9,
        ticks: 150,
        origin: { x: (box.left + box.width / 2) / window.innerWidth, y: (box.top + box.height / 2) / window.innerHeight },
        colors: CONFETTI_COLORS,
        disableForReducedMotion: true,
        zIndex: 100,
      });
    }, AT.hit * 1000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-title"
      className="fixed inset-0 z-50 flex flex-col items-center overflow-hidden bg-indigo px-6 pt-16 pb-10 text-center text-cream"
    >
      <motion.div
        initial={{ opacity: 0, ...pose({ y: 14 }, { y: 0 }) }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: at(AT.text), duration: 0.28 }}
      >
        <h1 id="match-title" className="font-display text-5xl font-bold">
          {text?.title ?? copy.match.title}
        </h1>
        <p className="mt-2 text-[#D6D3F2]">{text?.body ?? copy.match.body(other.first_name)}</p>
      </motion.div>

      {/* The two photos slide in from the sides and meet in the middle. */}
      <div className="relative my-8 flex h-48 items-center justify-center">
        <motion.div
          className="flex size-40 items-end justify-center overflow-hidden rounded-full bg-sunny ring-6 ring-cream"
          {...slideIn({ x: -190, rotate: -16 }, { x: 16, rotate: -6 })}
          transition={{ duration: reduce ? 0.25 : 0.55, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <Character body="#FF6B57" skin="#8D5A3B" className="h-36" />
        </motion.div>
        <motion.div
          className="flex size-40 items-end justify-center overflow-hidden rounded-full bg-coral-tint ring-6 ring-cream"
          {...slideIn({ x: 190, rotate: 16 }, { x: -16, rotate: 6 })}
          transition={{ duration: reduce ? 0.25 : 0.55, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <ProfilePhoto photo={other.photos[0]} alt={`${other.first_name}'s photo`} className="size-full" character={{ body: "#2EC4A6", skin: "#C68B5E", hair: "puffs", className: "h-36" }} />
        </motion.div>
      </div>

      {/* The logo heart, and the arrow that pierces it. */}
      <div className="relative flex h-24 w-full max-w-sm items-center justify-center">
        <motion.div
          ref={heartRef}
          animate={reduce ? undefined : { scale: [1, 1.5, 1] }}
          transition={{ delay: at(AT.hit), duration: 0.4, times: [0, 0.35, 1] }}
        >
          <Heart className="size-16" />
        </motion.div>
        <motion.div
          className="absolute"
          {...slideIn({ x: -300, rotate: -10 }, { x: 0, rotate: -10 })}
          transition={{ delay: at(AT.arrow), duration: reduce ? 0.25 : 0.45, ease: [0.5, 0, 0.9, 0.6] }}
        >
          <Arrow className="h-7 w-36" />
        </motion.div>
      </div>

      <motion.div
        className="mt-auto flex w-full max-w-sm flex-col gap-3"
        initial={{ opacity: 0, ...pose({ y: 12 }, { y: 0 }) }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: at(AT.actions), duration: 0.28 }}
      >
        <Link href={text?.href ?? `/matches/${matchId}`} className={buttonClass("primary")}>
          {text?.action ?? copy.match.sayHi}
        </Link>
        <button ref={closeRef} type="button" onClick={onClose} className="min-h-11 font-semibold underline underline-offset-4">
          {text?.close ?? copy.match.keepBrowsing}
        </button>
      </motion.div>
    </div>
  );
}
