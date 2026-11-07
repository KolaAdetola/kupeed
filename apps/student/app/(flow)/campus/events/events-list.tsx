"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { copy, getCampusEvents, type CampusEvent } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { EventCard } from "@/components/campus/event-card";
import { ErrorNote, Spinner } from "@/components/ui";

const c = copy.campus;

/** Every upcoming Kupeed Social. */
export function EventsList() {
  const [events, setEvents] = useState<CampusEvent[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getCampusEvents(getSupabase()).then(setEvents, () => setFailed(true));
  }, []);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <Link href="/campus" aria-label={c.event.back} className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-card text-indigo shadow-soft dark:text-ink">
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <h1 className="font-display text-3xl font-bold text-indigo dark:text-ink">{c.event.listTitle}</h1>
      </div>
      {failed ? (
        <ErrorNote>{c.loadFailed}</ErrorNote>
      ) : !events ? (
        <Spinner />
      ) : events.length === 0 ? (
        <p className="text-muted">{c.socials.none}</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {events.map((e) => (
            <li key={e.id}>
              <EventCard event={e} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
