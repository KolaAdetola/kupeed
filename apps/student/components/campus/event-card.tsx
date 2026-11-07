"use client";

import Link from "next/link";
import { Clock, MapPin } from "lucide-react";
import { copy, eventTimes, formatPrice, type CampusEvent } from "@campus/shared";
import { EventCover } from "./event-cover";
import { buttonClass } from "@/components/ui";

const c = copy.campus.event;

/** An event in the Campus tab: cover, title, where and when, the verified pill and an RSVP button. */
export function EventCard({ event }: { event: CampusEvent }) {
  return (
    <article className="overflow-hidden rounded-3xl bg-card shadow-soft">
      <Link href={`/campus/events/${event.id}`} aria-label={event.title} className="block">
        <EventCover event={event} className="h-[110px]" />
      </Link>
      <div className="flex flex-col gap-2.5 p-4">
        <h3 className="font-display text-xl leading-tight font-bold text-indigo dark:text-ink">
          <Link href={`/campus/events/${event.id}`}>{event.title}</Link>
        </h3>
        <p className="flex items-center gap-1.5 text-sm text-muted">
          <MapPin aria-hidden className="size-4 shrink-0" />
          {event.venue}
        </p>
        <p className="flex items-center gap-1.5 text-sm text-muted">
          <Clock aria-hidden className="size-4 shrink-0" />
          {eventTimes(event.starts_at, event.ends_at)} · {formatPrice(event.price_naira)}
          {event.spots_left !== null && ` · ${event.going ? c.going : c.spotsLeft(event.spots_left)}`}
        </p>
        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="inline-flex items-center rounded-full bg-mint-tint px-3 py-1.5 text-xs font-bold text-ink-fixed">{c.verifiedOnly}</span>
          <Link href={`/campus/events/${event.id}`} className={buttonClass("primary", "h-11 w-auto rounded-2xl px-6 text-base")}>
            {event.going ? c.going : c.rsvp}
          </Link>
        </div>
      </div>
    </article>
  );
}
