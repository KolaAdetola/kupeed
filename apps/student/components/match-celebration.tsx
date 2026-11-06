"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import Link from "next/link";
import { copy, type ProfileCard } from "@campus/shared";
import { useSignedUrls } from "@/lib/use-signed-urls";
import { buttonClass } from "@/components/ui";
import { Character, Heart } from "@/components/illustrations";

const CONFETTI = [
  { x: -140, y: -210, c: "#FF6B57" }, { x: 130, y: -200, c: "#FFC94D" }, { x: -160, y: 40, c: "#2EC4A6" },
  { x: 150, y: 60, c: "#FF6B57" }, { x: -40, y: -240, c: "#2EC4A6" }, { x: 60, y: -250, c: "#FFC94D" },
  { x: -110, y: 150, c: "#FFC94D" }, { x: 110, y: 170, c: "#2EC4A6" }, { x: 0, y: 200, c: "#FF6B57" },
];

/** Full-screen "It's a match!" with a one-shot confetti burst. */
export function MatchCelebration({
  other,
  matchId,
  onClose,
}: {
  other: ProfileCard;
  matchId: string;
  onClose: () => void;
}) {
  const main = other.photos[0];
  const urls = useSignedUrls([main?.thumb ?? main?.path]);
  const src = main ? urls[main.thumb ?? main.path] : undefined;
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-title"
      className="fixed inset-0 z-50 flex flex-col items-center overflow-hidden bg-indigo px-6 pt-16 pb-10 text-center text-cream"
    >
      {CONFETTI.map((p, i) => (
        <span
          key={i}
          aria-hidden
          className="absolute top-72 left-1/2 h-4 w-2.5 animate-confetti rounded-sm"
          style={{ background: p.c, "--x": `${p.x}px`, "--y": `${p.y}px`, animationDelay: `${i * 0.08}s` } as CSSProperties}
        />
      ))}

      <h1 id="match-title" className="font-display text-5xl font-bold">
        {copy.match.title}
      </h1>
      <p className="mt-2 text-[#D6D3F2]">{copy.match.body(other.first_name)}</p>

      <div className="relative my-10 flex h-48 items-center justify-center">
        <div className="flex size-40 translate-x-4 -rotate-6 items-end justify-center overflow-hidden rounded-full bg-sunny ring-6 ring-cream">
          <Character body="#FF6B57" skin="#8D5A3B" className="h-36" />
        </div>
        <div className="flex size-40 -translate-x-4 rotate-6 items-end justify-center overflow-hidden rounded-full bg-coral-tint ring-6 ring-cream">
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={`${other.first_name}'s photo`} className="size-full object-cover" />
          ) : (
            <Character body="#2EC4A6" skin="#C68B5E" hair="puffs" className="h-36" />
          )}
        </div>
        <Heart className="absolute -bottom-2 left-1/2 size-14 -translate-x-1/2 animate-float" />
      </div>

      <div className="mt-auto flex w-full max-w-sm flex-col gap-3">
        <Link href={`/matches/${matchId}`} className={buttonClass("primary")}>
          {copy.match.sayHi}
        </Link>
        <button ref={closeRef} type="button" onClick={onClose} className="min-h-11 font-semibold underline underline-offset-4">
          {copy.match.keepBrowsing}
        </button>
      </div>
    </div>
  );
}
