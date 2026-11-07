"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  copy,
  formatToday,
  getCampusEvents,
  getCampusInfo,
  getSocialPoll,
  loadMeetupSpots,
  type CampusEvent,
  type MeetupSpot,
  type SocialPoll,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { DailyQuestionCard } from "@/components/caught-up/daily-question-card";
import { EventCard } from "@/components/campus/event-card";
import { SocialPollCard } from "@/components/campus/social-poll-card";
import { SpotCard } from "@/components/campus/spot-card";
import { ErrorNote, Spinner } from "@/components/ui";

const c = copy.campus;

type Data = { campus: string; events: CampusEvent[]; poll: SocialPoll | null; spots: MeetupSpot[] };

/**
 * The Campus tab: the question of the day, the next Kupeed Social (or a vote on the first one), and date
 * spots. Each part loads on its own, so one that can't be reached doesn't blank the rest.
 */
export function CampusView() {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    const sb = getSupabase();
    Promise.allSettled([getCampusInfo(sb), getCampusEvents(sb), getSocialPoll(sb), loadMeetupSpots(sb)]).then(
      ([info, events, poll, spots]) => {
        if (!alive) return;
        if ([info, events, poll, spots].every((r) => r.status === "rejected")) return setFailed(true);
        setFailed(false);
        setData({
          campus: info.status === "fulfilled" ? (info.value?.name ?? "") : "",
          events: events.status === "fulfilled" ? events.value : [],
          poll: poll.status === "fulfilled" ? poll.value : null,
          spots: spots.status === "fulfilled" ? spots.value : [],
        });
      },
    );
    return () => {
      alive = false;
    };
  }, [attempt]);

  // The date is worked out on the screen, not at build time, so it's always today's.
  const [today, setToday] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only clock
    setToday(formatToday(new Date()));
  }, []);

  const subtitle = [data?.campus, today].filter(Boolean).join(" · ");

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-0.5">
        <h1 className="font-display text-[30px] leading-tight font-bold text-indigo dark:text-ink">{c.title}</h1>
        <p className="text-sm font-semibold text-muted">{subtitle || " "}</p>
      </header>

      {failed ? (
        <div className="flex flex-col items-start gap-3">
          <ErrorNote>{c.loadFailed}</ErrorNote>
          <button type="button" className="min-h-11 font-bold text-indigo underline underline-offset-4 dark:text-ink" onClick={() => { setData(null); setFailed(false); setAttempt((n) => n + 1); }}>
            {c.retry}
          </button>
        </div>
      ) : !data ? (
        <Spinner />
      ) : (
        <>
          <DailyQuestionCard variant="campus" />

          {data.events.length > 0 ? (
            <section aria-labelledby="socials" className="flex flex-col gap-3">
              <SectionHeader id="socials" title={c.socials.title} href="/campus/events" />
              <EventCard event={data.events[0]} />
            </section>
          ) : (
            data.poll && <SocialPollCard poll={data.poll} />
          )}

          {data.spots.length > 0 && (
            <section aria-labelledby="spots" className="flex flex-col gap-3">
              <SectionHeader id="spots" title={c.spots.title} href="/campus/spots" />
              <ul className="-mx-5 flex gap-3 overflow-x-auto px-5 pb-2">
                {data.spots.map((s, i) => (
                  <li key={s.id} className="flex">
                    <SpotCard spot={s} index={i} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function SectionHeader({ id, title, href }: { id: string; title: string; href: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 id={id} className="font-display text-xl font-bold text-indigo dark:text-ink">
        {title}
      </h2>
      <Link href={href} className="inline-flex min-h-11 items-center text-sm font-bold text-coral-text underline underline-offset-4">
        {c.socials.seeAll}
      </Link>
    </div>
  );
}
