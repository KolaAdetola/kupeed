"use client";

import { motion, useAnimate } from "motion/react";
import { BookOpen, GraduationCap, Heart, Home, X } from "lucide-react";
import { copy, intentLabels, type ProfileCard } from "@campus/shared";
import { ProfilePhoto } from "@/components/profile-photo";
import { haptic, usePose } from "@/lib/motion";
import { Sticker, VerifiedBadge, cx } from "@/components/ui";
import { Banner } from "@/components/profile-view/banner";
import { usePhotoViewer } from "@/components/photo-viewer/photo-viewer";

/**
 * One person's card: photo, basics, shared stickers, intent and prompts. `expanded` is the
 * full profile (everything below the first prompt). It's controlled by the screen so the
 * button that opens it can sit in the decision bar.
 */
export function ProfileArticle({
  profile,
  expanded,
  hideShared = false,
  sharedAnswer,
}: {
  profile: ProfileCard;
  expanded: boolean;
  /** One questionnaire answer you both picked (feed cards only). Never more than one. */
  sharedAnswer?: { question: string; answer: string };
  /** Skip the "in common" row: when someone previews their own card, everything is in common with themselves. */
  hideShared?: boolean;
}) {
  const photo = profile.photos[0];
  const viewer = usePhotoViewer(profile.first_name);

  const interests = profile.interests ?? [];
  const shared = hideShared ? [] : interests.filter((i) => i.shared);
  const prompts = profile.prompts ?? [];

  return (
    <article className="overflow-hidden rounded-[32px] bg-card shadow-lifted">
      <div className="relative h-80 bg-sunny">
        {/* The full image for the big card. A shimmer shows until it's ready; the cartoon only when there's no photo. */}
        <ProfilePhoto
          photo={photo}
          size="full"
          eager
          alt={`${profile.first_name}'s photo`}
          className="size-full"
          character={{ body: "#2EC4A6", skin: "#C68B5E", hair: "puffs", className: "h-64" }}
        />

        {profile.photos.length > 1 && (
          <div className="absolute inset-x-3 top-3 flex gap-1" aria-hidden>
            {profile.photos.map((p, i) => (
              <span key={p.path} className={cx("h-1 flex-1 rounded-full", i === 0 ? "bg-card" : "bg-card/40")} />
            ))}
          </div>
        )}
        {profile.photos.length > 0 && (
          // Tap the photo to open every photo full screen (swipe between them there).
          <button
            type="button"
            aria-label={copy.photoViewer.open(profile.first_name)}
            aria-haspopup="dialog"
            onClick={(e) => viewer.open(profile.photos, 0, e.currentTarget)}
            className="absolute inset-0"
          />
        )}
        {viewer.viewer}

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
        {sharedAnswer && (
          <p className="self-start rounded-full bg-sunny-tint px-3 py-1 text-sm font-bold text-ink-fixed">
            <span aria-hidden>✨ </span>
            {copy.vibe.sharedOnCard(sharedAnswer.answer)}
          </p>
        )}
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 className="font-display text-2xl font-semibold">
            {profile.first_name}
            {profile.age != null && `, ${profile.age}`}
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
            {/* Their banner is part of the full profile (a theme, or a photo they chose). */}
            {profile.banner && <Banner banner={profile.banner} className="relative h-24 w-full rounded-2xl" />}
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
  );
}

/** Someone's own card, read-only, as other students see it (the "Preview my card" sheet). */
export function MatchCard({ profile }: { profile: ProfileCard }) {
  return <ProfileArticle profile={profile} expanded hideShared />;
}

/**
 * Pass, See more, Interested. The round buttons squish when pressed and give a short buzz
 * on phones that support it. They sit outside the card so they stay put while it flies away.
 */
export function DecisionBar({
  busy,
  popped = false,
  expanded,
  onToggle,
  onPass,
  onInterested,
}: {
  busy?: boolean;
  /** The heart stays filled while an Interested is on its way. */
  popped?: boolean;
  expanded: boolean;
  onToggle: () => void;
  onPass: () => void;
  onInterested: () => void;
}) {
  const { reduce } = usePose();
  const [heart, animateHeart] = useAnimate<HTMLSpanElement>();
  return (
    <div className="flex items-center justify-center gap-6">
      <motion.button
        type="button"
        aria-label="Pass"
        disabled={busy}
        onClick={() => {
          haptic(15);
          onPass();
        }}
        whileTap={{ scale: 0.86 }}
        transition={{ duration: 0.1 }}
        className="flex size-16 items-center justify-center rounded-full bg-card text-indigo shadow-[inset_0_0_0_2.5px_var(--color-indigo),0_4px_0_var(--color-indigo)] active:translate-y-1 disabled:opacity-60 dark:text-ink"
      >
        <X className="size-7" />
      </motion.button>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="min-h-11 text-sm font-bold text-indigo underline-offset-4 hover:underline dark:text-ink"
      >
        {expanded ? "Show less" : "See more"}
      </button>
      <motion.button
        type="button"
        aria-label="Interested"
        disabled={busy}
        onClick={() => {
          haptic(15);
          // The heart pops (fills and bounces) so the tap is felt before the card flies. Reduced motion: it just fills.
          if (heart.current) {
            animateHeart(heart.current, reduce ? { opacity: [0.6, 1] } : { scale: [1, 1.35, 0.95, 1] }, { duration: reduce ? 0.15 : 0.28 });
          }
          onInterested();
        }}
        whileTap={{ scale: 0.86 }}
        transition={{ duration: 0.1 }}
        className="group flex size-20 items-center justify-center rounded-full bg-coral text-ink-fixed shadow-chunky-coral active:translate-y-1 disabled:opacity-60"
      >
        <span ref={heart} className="flex">
          <Heart className={cx("size-9 transition-[fill]", popped && "fill-current")} strokeWidth={2.4} />
        </span>
      </motion.button>
    </div>
  );
}
