"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowLeft, BadgeCheck, Eye, MessageCircle, MoreHorizontal, Pencil, Plus, Share2, Shield } from "lucide-react";
import { MAX_PHOTOS, copy, intentLabels, type ProfileCard } from "@campus/shared";
import { ProfilePhoto } from "@/components/profile-photo";
import { usePhotoViewer } from "@/components/photo-viewer/photo-viewer";
import { Sticker, buttonClass } from "@/components/ui";
import { Banner } from "./banner";

const c = copy.profileView;

export type ProfileViewMode =
  | { kind: "own"; onPreview: () => void; onShare: () => void; onMore: () => void }
  | { kind: "match"; backHref: string; chatHref: string; onSafety: () => void };

// Cream at 92% with indigo icons in light mode; deep ink at 85% with cream icons in dark mode.
const glass = "bg-cream/92 text-indigo shadow-soft dark:bg-ink-fixed/85 dark:text-cream";
const roundBtn = `flex size-11 items-center justify-center rounded-full ${glass}`;

/** The banner is this tall, and the photo starts 296px down it (390px-wide reference design). */
const BANNER_H = "max(55dvh, 360px)";

/**
 * A whole profile with a banner, used for your own Me tab and for a match's profile.
 * It only ever draws a ProfileCard, the same shape every other student is seen in, so it can't show
 * anything the card doesn't carry. There is no online or last-seen anywhere on it.
 *   above: extra content before the photos (your profile strength)
 *   below: extra content at the end (your Privacy / Settings shortcuts)
 *   matchedDays: how many days ago the two of you matched (match view only)
 */
export function ProfileView({
  card,
  mode,
  matchedDays,
  above,
  below,
}: {
  card: ProfileCard;
  mode: ProfileViewMode;
  matchedDays?: number;
  above?: ReactNode;
  below?: ReactNode;
}) {
  const own = mode.kind === "own";
  const main = card.photos[0];
  const viewer = usePhotoViewer(card.first_name);
  const pv = copy.photoViewer;

  const interests = card.interests ?? [];
  const shared = own ? [] : interests.filter((i) => i.shared);
  const others = own ? interests : interests.filter((i) => !i.shared);
  const prompts = card.prompts ?? [];

  const heading = "text-xs font-bold tracking-wide text-muted uppercase";

  return (
    <div className="flex flex-col">
      {viewer.viewer}
      {/* Banner: edge to edge, about 55% of the screen, the bottom 190px fading into the page colour. */}
      <div className="relative -mx-5 -mt-[max(1.5rem,env(safe-area-inset-top))]" style={{ height: BANNER_H }}>
        <Banner banner={card.banner} className="absolute inset-0" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-[190px] bg-linear-to-t from-surface from-25% to-transparent" />

        <div className="absolute inset-x-0 top-0 flex items-center justify-between px-5 pt-[max(3.5rem,env(safe-area-inset-top))]">
          {mode.kind === "own" ? (
            <>
              <span className={`inline-flex h-9 items-center rounded-full px-4 font-display text-[15px] font-semibold ${glass}`}>{c.pill}</span>
              <div className="flex gap-2">
                <button type="button" aria-label={c.preview} onClick={mode.onPreview} className={roundBtn}>
                  <Eye aria-hidden className="size-5" />
                </button>
                <button type="button" aria-label={c.share} onClick={mode.onShare} className={roundBtn}>
                  <Share2 aria-hidden className="size-5" />
                </button>
                <button type="button" aria-label={c.more} aria-haspopup="dialog" onClick={mode.onMore} className={roundBtn}>
                  <MoreHorizontal aria-hidden className="size-5" />
                </button>
              </div>
            </>
          ) : (
            <>
              <Link href={mode.backHref} aria-label={c.back} className={roundBtn}>
                <ArrowLeft aria-hidden className="size-5" />
              </Link>
              <button type="button" aria-label={c.safety} aria-haspopup="dialog" onClick={mode.onSafety} className={roundBtn}>
                <MoreHorizontal aria-hidden className="size-5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Identity block: starts 296px from the top of the banner, so it sits over the fade. */}
      <motion.div
        className="relative z-10 flex flex-col gap-3"
        style={{ marginTop: `calc(296px - ${BANNER_H})` }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2 }}
      >
        <div className="flex items-end gap-4 pl-2">
          <span className="relative m-2 block size-[104px] shrink-0 rounded-full shadow-[0_0_0_4px_var(--color-surface),0_0_0_8px_var(--color-coral)]">
            {main ? (
              <button
                type="button"
                aria-label={pv.open(card.first_name)}
                aria-haspopup="dialog"
                onClick={(e) => viewer.open(card.photos, 0, e.currentTarget)}
                className="block size-full rounded-full"
              >
                <ProfilePhoto photo={main} alt="" className="size-full rounded-full" />
              </button>
            ) : (
              <ProfilePhoto photo={main} alt={`${card.first_name}’s main photo`} className="size-full rounded-full" />
            )}
            {card.verified && (
              <span className="absolute -right-2 -bottom-2 rounded-full bg-surface p-0.5">
                <BadgeCheck aria-label="Verified student" className="size-8 fill-mint text-ink-fixed" />
              </span>
            )}
          </span>
          <div className="flex min-w-0 flex-1 flex-col pb-2">
            <h1 className="font-display text-[30px] leading-tight font-bold text-indigo dark:text-ink">
              {card.first_name}
              {card.age != null && `, ${card.age}`}
            </h1>
            <p className="text-sm font-semibold text-muted">{[card.course, card.year_level].filter(Boolean).join(" · ")}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="rounded-full bg-indigo px-3 py-1 text-xs font-bold text-cream dark:bg-cream dark:text-ink-fixed">
            {intentLabels[card.intent]}
          </span>
          {matchedDays !== undefined && <span className="text-xs text-muted">{c.matched(matchedDays)}</span>}
        </div>

        <div className="flex gap-3">
          {mode.kind === "own" ? (
            <>
              <Link href="/me/edit" className={buttonClass("primary", "flex-[1.5] gap-2 px-3 whitespace-nowrap", true)}>
                <Pencil aria-hidden className="size-5" /> {c.edit}
              </Link>
              <button type="button" onClick={mode.onPreview} className={buttonClass("secondary", "flex-1 gap-2 px-3 whitespace-nowrap", true)}>
                <Eye aria-hidden className="size-5" /> {c.preview}
              </button>
            </>
          ) : (
            <>
              <Link href={mode.chatHref} className={buttonClass("primary", "flex-1 gap-2", true)}>
                <MessageCircle aria-hidden className="size-5" /> {c.chat}
              </Link>
              <button
                type="button"
                aria-label={c.safety}
                aria-haspopup="dialog"
                onClick={mode.onSafety}
                className="flex size-[52px] shrink-0 items-center justify-center rounded-[20px] bg-indigo text-cream shadow-chunky-indigo active:translate-y-1"
              >
                <Shield aria-hidden className="size-6" />
              </button>
            </>
          )}
        </div>
      </motion.div>

      <div className="mt-6 flex flex-col gap-6">
        {above}

        {(card.photos.length > 0 || own) && (
          <section aria-label={own ? c.sections.myPhotos : c.sections.photos} className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 className={heading}>{own ? c.sections.myPhotos : c.sections.photos}</h2>
              {own && (
                <Link href="/me/edit?section=photos" className="inline-flex min-h-11 items-center text-sm font-bold text-coral-text">
                  {c.sections.edit}
                </Link>
              )}
            </div>
            <ul className="-mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-1">
              {card.photos.map((p, i) => {
                return (
                  <li key={p.path} className="shrink-0 snap-start">
                    <button
                      type="button"
                      aria-label={pv.openAt(card.first_name, i + 1)}
                      aria-haspopup="dialog"
                      onClick={(e) => viewer.open(card.photos, i, e.currentTarget)}
                      className="block rounded-2xl"
                    >
                      <ProfilePhoto photo={p} alt="" className="h-[88px] w-[70px] rounded-2xl" />
                    </button>
                  </li>
                );
              })}
              {own && card.photos.length < MAX_PHOTOS && (
                <li className="shrink-0">
                  <Link
                    href="/me/edit?section=photos"
                    aria-label={c.sections.addPhoto}
                    className="flex h-[88px] w-[70px] items-center justify-center rounded-2xl border-2 border-dashed border-outline text-muted"
                  >
                    <Plus aria-hidden className="size-6" />
                  </Link>
                </li>
              )}
            </ul>
          </section>
        )}

        {prompts.length > 0 && (
          <section aria-label={c.sections.prompts} className="flex flex-col gap-3">
            {prompts.map((p) => (
              <div key={p.question} className="rounded-2xl bg-card p-4 shadow-soft">
                <p className="text-xs font-bold tracking-wide text-coral-text uppercase">{p.question}</p>
                <p className="font-display mt-1 text-lg">{p.answer}</p>
              </div>
            ))}
          </section>
        )}

        {interests.length > 0 && (
          <section aria-label={own ? c.sections.myStickers : c.sections.stickers} className="flex flex-col gap-2">
            <h2 className={heading}>{own ? c.sections.myStickers : c.sections.stickers}</h2>
            <div className="flex flex-wrap items-center gap-2">
              {shared.length > 0 && <span className="text-xs font-bold text-muted">{c.inCommon(shared.length)}</span>}
              {shared.map((i, n) => (
                <Sticker key={i.slug} label={i.label} index={n} />
              ))}
              {others.map((i, n) => (
                <Sticker key={i.slug} label={i.label} index={own ? n : undefined} muted={!own} />
              ))}
            </div>
          </section>
        )}

        {below}
      </div>
    </div>
  );
}
