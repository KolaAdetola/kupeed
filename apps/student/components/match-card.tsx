"use client";

import { useState } from "react";
import { BookOpen, GraduationCap, Heart, Home, X } from "lucide-react";
import { intentLabels, type ProfileCard } from "@campus/shared";
import { useSignedUrls } from "@/lib/use-signed-urls";
import { Character } from "@/components/illustrations";
import { Sticker, VerifiedBadge, cx } from "@/components/ui";

type Props = {
  profile: ProfileCard;
  busy?: boolean;
  onInterested?: () => void;
  onPass?: () => void;
  /** Read-only: no Pass or Interested buttons, and everything expanded. Used to show someone their own card. */
  preview?: boolean;
};

/** One curated suggestion: photo, basics, shared stickers, intent, one prompt. */
export function MatchCard({ profile, busy, onInterested, onPass, preview = false }: Props) {
  const [expanded, setExpanded] = useState(preview);
  const [photoIndex, setPhotoIndex] = useState(0);
  const urls = useSignedUrls(profile.photos.map((p) => p.path));
  const photo = profile.photos[photoIndex];
  const photoUrl = photo ? urls[photo.path] : undefined;

  const interests = profile.interests ?? [];
  // In a preview the viewer is the owner, so everything would be "in common" with themselves.
  const shared = preview ? [] : interests.filter((i) => i.shared);
  const prompts = profile.prompts ?? [];

  return (
    <div className="flex flex-col gap-5">
      <article className="overflow-hidden rounded-[32px] bg-card shadow-lifted">
        <div className="relative h-80 bg-sunny">
          {photoUrl ? (
            // Signed URLs change hourly, so plain <img> beats the image optimiser here.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoUrl} alt={`${profile.first_name}'s photo`} className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-end justify-center">
              <Character body="#2EC4A6" skin="#C68B5E" hair="puffs" className="h-64" />
            </div>
          )}

          {profile.photos.length > 1 && (
            <div className="absolute inset-x-3 top-3 flex gap-1" aria-hidden>
              {profile.photos.map((p, i) => (
                <span key={p.path} className={cx("h-1 flex-1 rounded-full", i === photoIndex ? "bg-card" : "bg-card/40")} />
              ))}
            </div>
          )}
          {profile.photos.length > 1 && (
            <button
              type="button"
              aria-label="Next photo"
              onClick={() => setPhotoIndex((i) => (i + 1) % profile.photos.length)}
              className="absolute inset-y-0 right-0 w-1/2"
            />
          )}

          {profile.verified && (
            <span className="absolute top-6 left-3">
              <VerifiedBadge bounce />
            </span>
          )}
          <span className="absolute bottom-3 left-3 rounded-full bg-indigo px-3 py-1 text-xs font-bold text-cream">
            {intentLabels[profile.intent]}
          </span>
        </div>

        <div className="flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h2 className="font-display text-2xl font-semibold">
              {profile.first_name}, {profile.age}
            </h2>
            <span className="text-sm font-semibold text-muted">
              {[profile.course, profile.year_level].filter(Boolean).join(" · ")}
            </span>
          </div>

          {shared.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-muted">{shared.length} in common</span>
              {shared.map((i, n) => (
                <Sticker key={i.slug} label={i.label} index={n} />
              ))}
            </div>
          )}

          {prompts[0] && (
            <p className="text-sm leading-relaxed">
              <strong>{prompts[0].question}</strong> {prompts[0].answer}
            </p>
          )}

          {expanded && (
            <div className="flex flex-col gap-3 border-t border-line pt-3">
              <div className="flex flex-wrap gap-2 text-sm font-semibold">
                {profile.course && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-sunk px-3 py-1.5">
                    <BookOpen aria-hidden className="size-4" /> {profile.course}
                  </span>
                )}
                {profile.year_level && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-sunk px-3 py-1.5">
                    <GraduationCap aria-hidden className="size-4" /> {profile.year_level}
                  </span>
                )}
                {profile.hall && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-sunk px-3 py-1.5">
                    <Home aria-hidden className="size-4" /> {profile.hall}
                  </span>
                )}
              </div>
              {prompts.slice(1).map((p) => (
                <div key={p.question} className="rounded-2xl bg-surface p-4">
                  <p className="text-xs font-bold tracking-wide text-coral-text uppercase">{p.question}</p>
                  <p className="font-display mt-1 text-lg">{p.answer}</p>
                </div>
              ))}
              {interests.length > shared.length && (
                <div className="flex flex-wrap gap-2">
                  {interests
                    .filter((i) => !i.shared)
                    .map((i) => (
                      <Sticker key={i.slug} label={i.label} muted />
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      </article>

      {!preview && (
      <div className="flex items-center justify-center gap-6">
        <button
          type="button"
          aria-label="Pass"
          disabled={busy}
          onClick={onPass}
          className="flex size-16 items-center justify-center rounded-full bg-card text-indigo shadow-[inset_0_0_0_2.5px_#2d2a6e,0_4px_0_#2d2a6e] active:translate-y-1 disabled:opacity-60 dark:text-ink"
        >
          <X className="size-7" />
        </button>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="min-h-11 text-sm font-bold text-indigo underline-offset-4 hover:underline dark:text-ink"
        >
          {expanded ? "Show less" : "See more"}
        </button>
        <button
          type="button"
          aria-label="Interested"
          disabled={busy}
          onClick={onInterested}
          className="flex size-20 items-center justify-center rounded-full bg-coral text-ink-fixed shadow-chunky-coral active:translate-y-1 disabled:opacity-60"
        >
          <Heart className="size-9" strokeWidth={2.4} />
        </button>
      </div>
      )}
    </div>
  );
}
