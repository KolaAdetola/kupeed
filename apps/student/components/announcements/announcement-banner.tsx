"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Megaphone, X } from "lucide-react";
import { copy, dismissAnnouncement, getAnnouncementBanner, type AnnouncementItem } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { AnnouncementLink } from "./announcement-link";

const c = copy.announcements;
/** Only the Today and Matches tabs carry the banner. */
const SHOWN_ON = ["/today", "/matches"];

/**
 * The latest live announcement, at the top of Today and Matches. The student can dismiss it (stored on the server, so it stays
 * dismissed on every device). Uses usePathname, so it sits inside <Suspense> in the layout.
 */
export function AnnouncementBanner() {
  const path = usePathname();
  const onTab = SHOWN_ON.includes(path);
  const [item, setItem] = useState<AnnouncementItem | null>(null);

  useEffect(() => {
    if (!onTab) return;
    let alive = true;
    getAnnouncementBanner(getSupabase()).then(
      (a) => alive && setItem(a),
      () => {}, // no banner if it can't load (or the migration isn't in yet)
    );
    return () => {
      alive = false;
    };
  }, [onTab, path]);

  if (!onTab || !item) return null;

  function dismiss() {
    if (!item) return;
    const id = item.id;
    setItem(null);
    void dismissAnnouncement(getSupabase(), id).catch(() => {});
  }

  return (
    <section aria-labelledby={`ann-${item.id}`} className="relative mb-4 flex gap-3 rounded-3xl bg-sunny-tint p-4 pr-12 text-ink-fixed shadow-soft">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-sunny">
        <Megaphone aria-hidden className="size-5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-xs font-bold tracking-wider uppercase opacity-80">{c.banner}</p>
        <h2 id={`ann-${item.id}`} className="font-bold">
          {item.title}
        </h2>
        <p className="line-clamp-3 text-sm">{item.body}</p>
        {item.link_url && item.link_label && (
          <AnnouncementLink
            url={item.link_url}
            label={item.link_label}
            className="mt-1 inline-flex min-h-11 items-center self-start rounded-full bg-indigo px-4 text-sm font-bold text-cream"
          />
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label={`${c.dismiss}: ${item.title}`}
        className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-full hover:bg-sunny"
      >
        <X aria-hidden className="size-5" />
      </button>
    </section>
  );
}
