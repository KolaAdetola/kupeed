"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Clock, MapPin, ShieldCheck, Ticket } from "lucide-react";
import { RpcError, copy, eventTimes, formatEventDay, formatPrice, getCampusEvents, rsvpEvent, type CampusEvent } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { EventCover } from "@/components/campus/event-cover";
import { Button, ErrorNote, Spinner } from "@/components/ui";

const c = copy.campus.event;

/** One event: cover, the facts, a short description, a calm safety note and a sticky RSVP button. */
export function EventDetail({ id }: { id: string }) {
  const [event, setEvent] = useState<CampusEvent | null | undefined>(undefined); // undefined = loading, null = not found
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getCampusEvents(getSupabase()).then(
      (list) => setEvent(list.find((e) => e.id === id) ?? null),
      () => setFailed(true),
    );
  }, [id]);

  async function toggle(going: boolean) {
    setBusy(true);
    setError(null);
    try {
      setEvent(await rsvpEvent(getSupabase(), id, going));
    } catch (e) {
      const hint = e instanceof RpcError ? (e.hint as keyof typeof c.errors | undefined) : undefined;
      setError(hint && hint in c.errors ? c.errors[hint] : c.errors.failed);
      getCampusEvents(getSupabase()).then((list) => setEvent(list.find((x) => x.id === id) ?? null), () => {});
    } finally {
      setBusy(false);
    }
  }

  if (failed) return <ErrorNote>{copy.campus.loadFailed}</ErrorNote>;
  if (event === undefined) return <Spinner />;
  if (event === null) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="text-muted">{c.notFound}</p>
        <Link href="/campus" className="font-bold text-indigo underline underline-offset-4 dark:text-ink">
          {c.back}
        </Link>
      </div>
    );
  }

  const full = event.spots_left === 0 && !event.going;

  return (
    <div className="-mt-[max(1.5rem,env(safe-area-inset-top))] -mx-5 flex min-h-dvh flex-col">
      <div className="relative">
        <EventCover event={event} className="h-56" showBadge={false} />
        <Link
          href="/campus"
          aria-label={c.back}
          className="absolute top-[max(1rem,env(safe-area-inset-top))] left-4 flex size-11 items-center justify-center rounded-full bg-white text-ink-fixed shadow-soft"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
      </div>

      <div className="-mt-6 flex flex-1 flex-col gap-4 rounded-t-sheet bg-surface px-5 pt-5 pb-32">
        <span className="self-start rounded-full bg-mint-tint px-3 py-1 text-xs font-bold text-ink-fixed">{copy.campus.event.verifiedOnly}</span>
        <h1 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">{event.title}</h1>

        <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-3xl bg-card shadow-soft">
          <InfoRow icon={<Clock aria-hidden className="size-5" />} tint="bg-coral-tint" title={formatEventDay(event.starts_at)} sub={eventTimes(event.starts_at, event.ends_at)} />
          <InfoRow icon={<MapPin aria-hidden className="size-5" />} tint="bg-lilac" title={event.venue} sub={c.onCampus} />
          <InfoRow
            icon={<Ticket aria-hidden className="size-5" />}
            tint="bg-sunny-tint"
            title={formatPrice(event.price_naira)}
            sub={event.spots_left !== null ? (event.spots_left === 0 ? c.full : c.spotsLeft(event.spots_left)) : undefined}
          />
        </ul>

        {event.description && <p className="leading-relaxed">{event.description}</p>}

        <p className="flex gap-3 rounded-3xl bg-indigo p-4 text-sm font-semibold text-cream">
          <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-mint" />
          {c.safety}
        </p>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-md flex-col gap-2 bg-surface/95 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {error && <ErrorNote>{error}</ErrorNote>}
        {event.going ? (
          <>
            <p role="status" className="flex items-center justify-center gap-2 font-display text-lg font-bold text-indigo dark:text-ink">
              <Check aria-hidden className="size-5 text-mint-text" />
              {c.going}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => toggle(false)}
              className="min-h-11 text-sm font-bold text-indigo underline underline-offset-4 disabled:opacity-60 dark:text-ink"
            >
              {busy ? c.saving : c.cancelRsvp}
            </button>
          </>
        ) : (
          <Button disabled={busy || full} onClick={() => toggle(true)}>
            {full ? c.full : busy ? c.saving : c.imGoing}
          </Button>
        )}
      </div>
    </div>
  );
}

function InfoRow({ icon, tint, title, sub }: { icon: React.ReactNode; tint: string; title: string; sub?: string }) {
  return (
    <li className="flex items-center gap-3 p-4">
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl text-ink-fixed ${tint}`}>{icon}</span>
      <span className="flex flex-col">
        <span className="font-bold">{title}</span>
        {sub && <span className="text-sm text-muted">{sub}</span>}
      </span>
    </li>
  );
}
