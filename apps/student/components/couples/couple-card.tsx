"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import { copy, endCouple, formatCoupleDate, getCouple, respondCouple, type Couple } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { ErrorNote, cx } from "@/components/ui";
import { coupleError } from "./helpers";
import { useCouple } from "./couple-provider";

const c = copy.couples.card;

/**
 * The "make it official" card in the chat. One card follows the couple from the request to the end: a request
 * with Yes / Not yet, then "You're official", and later a quiet "Couples mode has ended" (never anyone's name
 * as the reason). It reads the couple row live, so both people see changes as they happen.
 */
export function CoupleCard({ coupleId, meId, name }: { coupleId: string; meId: string; name: string; matchId: string }) {
  const { refresh } = useCouple();
  const [couple, setCouple] = useState<Couple | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now()); // when this card was drawn: is the keep window still open?

  const load = useCallback(async () => {
    try {
      setCouple(await getCouple(getSupabase(), coupleId));
    } catch {
      setCouple((cur) => cur ?? null);
    }
  }, [coupleId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
    const sb = getSupabase();
    const channel = sb
      .channel(`couple-card:${coupleId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "couples", filter: `id=eq.${coupleId}` }, () => {
        load();
      })
      .subscribe();
    return () => {
      sb.removeChannel(channel);
    };
  }, [coupleId, load]);

  async function act(fn: () => Promise<Couple>) {
    setBusy(true);
    setError(null);
    try {
      setCouple(await fn());
      refresh();
    } catch (e) {
      setError(coupleError(e));
      load();
    } finally {
      setBusy(false);
    }
  }

  if (!couple) return null;
  const mine = couple.requested_by === meId;
  const sb = () => getSupabase();

  let status: string;
  let body: React.ReactNode = null;

  if (couple.status === "requested") {
    status = mine ? c.youAsked(name) : c.wantsTo(name);
    body = mine ? (
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted">{c.waiting}</p>
        <TextButton disabled={busy} onClick={() => act(() => endCouple(sb(), couple.id))}>
          {c.withdraw}
        </TextButton>
      </div>
    ) : (
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => act(() => respondCouple(sb(), couple.id, true))}
          className="font-display min-h-11 flex-1 rounded-2xl bg-coral px-3 text-base font-semibold text-ink-fixed shadow-chunky-coral active:translate-y-1 disabled:opacity-60"
        >
          {c.yes}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => act(() => respondCouple(sb(), couple.id, false))}
          className="font-display min-h-11 flex-1 rounded-2xl bg-card px-3 text-base font-semibold text-indigo ring-2 ring-outline disabled:opacity-60 dark:text-ink"
        >
          {c.notYet}
        </button>
      </div>
    );
  } else if (couple.status === "active") {
    status = c.active;
    body = (
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">{couple.started_at ? c.since(formatCoupleDate(couple.started_at)) : ""}</p>
        <Link href="/us" className="font-display inline-flex min-h-11 items-center rounded-2xl bg-coral px-5 text-base font-semibold text-ink-fixed shadow-chunky-coral active:translate-y-1">
          {c.openUs}
        </Link>
      </div>
    );
  } else if (couple.started_at) {
    // It had started. Plain words, no reason and no name.
    status = c.ended;
    const keep = couple.memories_keep_until && Date.parse(couple.memories_keep_until) > now ? couple.memories_keep_until : null;
    body = keep ? (
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">{c.keptUntil(formatCoupleDate(keep))}</p>
        <Link href={`/us/memories/${couple.id}`} className="min-h-11 shrink-0 content-center text-sm font-bold text-indigo underline underline-offset-4 dark:text-ink">
          {c.view}
        </Link>
      </div>
    ) : null;
  } else {
    // Asked, but it never started: declined, withdrawn or timed out.
    status = c.declined;
  }

  return (
    <li className={cx("flex w-full", mine ? "justify-end" : "justify-start")}>
      <article aria-label={c.title} className="w-full max-w-[19rem] overflow-hidden rounded-3xl bg-card shadow-soft">
        <header className="flex items-center gap-2 bg-coral-tint px-3 py-2 text-ink-fixed">
          <Heart aria-hidden className="size-4 shrink-0" />
          <span className="truncate text-xs font-bold">
            {c.title} · {status}
          </span>
        </header>
        {(body || error) && (
          <div className="flex flex-col gap-2 p-3">
            {body}
            {error && <ErrorNote>{error}</ErrorNote>}
          </div>
        )}
      </article>
    </li>
  );
}

function TextButton({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...props} className="min-h-11 self-start text-sm font-bold text-indigo underline underline-offset-4 disabled:opacity-60 dark:text-ink">
      {children}
    </button>
  );
}
