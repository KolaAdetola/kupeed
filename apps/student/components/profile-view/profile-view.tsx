"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, BadgeCheck, Eye, MessageCircle, MoreHorizontal, Share2, Shield } from "lucide-react";
import { copy, intentLabels, type ProfileCard } from "@campus/shared";
import { useSignedUrls } from "@/lib/use-signed-urls";
import { Character } from "@/components/illustrations";
import { Sticker, buttonClass, cx } from "@/components/ui";
import { Banner } from "./banner";

const c = copy.profileView;

export type ProfileViewMode =
  | { kind: "own"; onPreview: () => void; onShare: () => void; onMore: () => void }
  | { kind: "match"; backHref: string; chatHref: string; onSafety: () => void };

const roundBtn = "flex size-11 items-center justify-center rounded-full bg-card text-indigo shadow-soft dark:text-ink";

/**
 * A whole profile with a banner, used for your own Me tab and for a match's profile.
 * It only ever draws a ProfileCard, the same shape every other student is seen in, so it can't show
 * anything the card doesn't carry. There is no online or last-seen anywhere on it.
 *   above: extra content before the photos (your profile strength)
 *   below: extra content at the end (your Privacy / Settings shortcuts)
 */
export function ProfileView({
  card,
  mode,
  above,
  below,
}: {
  card: ProfileCard;
  mode: ProfileViewMode;
  above?: ReactNode;
  below?: ReactNode;
}) {
  const own = mode.kind === "own";
  const main = card.photos[0];
  const urls = useSignedUrls(card.photos.map((p) => p.thumb ?? p.path));
  const src = (p: (typeof card.photos)[number]) => urls[p.thumb ?? p.path];
  const avatar = main ? src(main) : undefined;

  const interests = card.interests ?? [];
  const shared = own ? [] : interests.filter((i) => i.shared);
  const others = own ? interests : interests.filter((i) => !i.shared);
  const prompts = card.prompts ?? [];

  return (
    <div className="flex flex-col gap-6">
      {/* Banner: full width and about half the screen, fading into the page at the bottom. */}
      <div className="relative -mx-5 -mt-[max(1.5rem,env(safe-area-inset-top))] h-[55dvh] min-h-80">
        <Banner banner={card.banner} className="absolute inset-0" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-44 bg-linear-to-t from-surface to-transparent" />

        <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))]">
          {mode.kind === "match" ? (
            <Link href={mode.backHref} aria-label={c.back} className={roundBtn}>
              <ArrowLeft aria-hidden className="size-5" />
            </Link>
          ) : (
            <span />
          )}
          {mode.kind === "own" ? (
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
          ) : (
            <button type="button" aria-label={c.safety} aria-haspopup="dialog" onClick={mode.onSafety} className={roundBtn}>
              <MoreHorizontal aria-hidden className="size-5" />
            </button>
          )}
        </div>

        {/* The main photo in a coral ring, half on the banner, half below it. */}
        <div className="absolute -bottom-14 left-5 z-10">
          <span className="relative block size-28">
            <span className="flex size-full items-end justify-center overflow-hidden rounded-full bg-sunny ring-4 ring-coral">
              {avatar ? (
                // Signed URLs change hourly, so plain <img> beats the image optimiser here.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatar} alt={`${card.first_name}’s main photo`} className="size-full object-cover" />
              ) : (
                <Character body="#2EC4A6" skin="#C68B5E" className="h-[90%]" />
              )}
            </span>
            {card.verified && (
              <span className="absolute right-0 bottom-0 grid size-9 place-items-center rounded-full bg-card ring-2 ring-coral">
                <BadgeCheck aria-label="Verified student" className="size-7 fill-mint text-ink-fixed" />
              </span>
            )}
          </span>
        </div>

        {/* The two big buttons, to the right of the photo. */}
        <div className="absolute right-5 bottom-5 left-36 z-10 flex gap-3">
          {mode.kind === "own" ? (
            <>
              <Link href="/me/edit" className={buttonClass("primary", "flex-1 px-2 text-base whitespace-nowrap")}>
                {c.edit}
              </Link>
              <button type="button" onClick={mode.onPreview} className={buttonClass("secondary", "flex-1 px-2 text-base whitespace-nowrap")}>
                {c.preview}
              </button>
            </>
          ) : (
            <>
              <Link href={mode.chatHref} className={buttonClass("primary", "flex-1 gap-2 px-3 text-base")}>
                <MessageCircle aria-hidden className="size-5" /> {c.chat}
              </Link>
              <button
                type="button"
                aria-label={c.safety}
                aria-haspopup="dialog"
                onClick={mode.onSafety}
                className="flex size-14 shrink-0 items-center justify-center rounded-button bg-card text-indigo shadow-soft dark:text-ink"
              >
                <Shield aria-hidden className="size-6" />
              </button>
            </>
          )}
        </div>
      </div>

      <div className="mt-10 flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">
            {card.first_name}, {card.age}
          </h1>
          <span className="rounded-full bg-indigo px-3 py-1 text-xs font-bold text-cream">{intentLabels[card.intent]}</span>
        </div>
        <p className="font-semibold text-muted">{[card.course, card.year_level].filter(Boolean).join(" · ")}</p>
      </div>

      {above}

      {card.photos.length > 0 && (
        <section aria-label={c.photos} className="flex flex-col gap-2">
          <h2 className="text-sm font-bold tracking-wide text-muted uppercase">{c.photos}</h2>
          <ul className="-mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-1">
            {card.photos.map((p, i) => {
              const url = src(p);
              return (
                <li key={p.path} className="shrink-0 snap-start">
                  <span className="block h-44 w-32 overflow-hidden rounded-2xl bg-sunny">
                    {url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={url} alt={`${card.first_name}’s photo ${i + 1}`} className="size-full object-cover" />
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {prompts.length > 0 && (
        <section aria-label={c.prompts} className="flex flex-col gap-3">
          <h2 className="text-sm font-bold tracking-wide text-muted uppercase">{c.prompts}</h2>
          {prompts.map((p) => (
            <div key={p.question} className="rounded-2xl bg-card p-4 shadow-soft">
              <p className="text-xs font-bold tracking-wide text-coral-text uppercase">{p.question}</p>
              <p className="font-display mt-1 text-lg">{p.answer}</p>
            </div>
          ))}
        </section>
      )}

      {interests.length > 0 && (
        <section aria-label={c.stickers} className="flex flex-col gap-2">
          <h2 className="text-sm font-bold tracking-wide text-muted uppercase">{c.stickers}</h2>
          {shared.length > 0 && <p className="text-xs font-bold text-muted">{c.inCommon(shared.length)}</p>}
          <div className={cx("flex flex-wrap gap-2")}>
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
  );
}
