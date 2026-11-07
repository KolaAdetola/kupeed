"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight, LogOut, Trash2 } from "lucide-react";
import { copy, deleteCoupleNote, endCouple, formatCoupleDate, formatCoupleTime, monthsLabel, type Milestone } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { useCouple } from "@/components/couples/couple-provider";
import { coupleError } from "@/components/couples/helpers";
import { useCoupleHome } from "@/components/couples/use-couple-home";
import { Button, ErrorNote, Spinner, cx } from "@/components/ui";

const c = copy.couples.notes;

const DOT: Record<Milestone["kind"], string> = {
  struck: "bg-coral",
  first_message: "bg-sunny",
  first_date: "bg-mint",
  official: "bg-indigo",
  anniversary: "bg-lilac",
};

function milestoneText(m: Milestone) {
  switch (m.kind) {
    case "struck":
      return { title: c.struck, detail: null };
    case "first_message":
      return { title: c.firstMessage, detail: m.snippet ? `“${m.snippet}”` : null };
    case "first_date":
      return { title: c.firstDate, detail: m.place };
    case "official":
      return { title: c.official, detail: null };
    case "anniversary":
      return { title: c.anniversary(monthsLabel(m.months)), detail: null };
  }
}

/** 10d: notes you've left each other, your story so far (only things that really happened), and a quiet way to end Couples mode. */
export function NotesView() {
  const router = useRouter();
  const { refresh } = useCouple();
  const { home, status, reload, retry } = useCoupleHome();
  const [ending, setEnding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === "loading") return <Spinner />;
  if (status === "error") {
    return (
      <div className="flex flex-col gap-4 pt-6">
        <ErrorNote>{copy.couples.loadFailed}</ErrorNote>
        <Button onClick={retry}>{copy.couples.retry}</Button>
      </div>
    );
  }
  if (status === "none" || !home) {
    return (
      <div className="flex flex-col items-start gap-4 pt-6">
        <p className="text-muted">{copy.couples.card.ended}</p>
        <Link href="/today" className="font-bold text-indigo underline underline-offset-4 dark:text-ink">
          {copy.couples.home.backToToday}
        </Link>
      </div>
    );
  }

  const { couple, other, notes } = home;

  async function end() {
    setBusy(true);
    setError(null);
    try {
      await endCouple(getSupabase(), couple.id);
      await refresh();
      router.replace(`/matches/${couple.match_id}`);
    } catch (e) {
      setError(coupleError(e));
      setBusy(false);
    }
  }

  async function removeNote(id: string) {
    try {
      await deleteCoupleNote(getSupabase(), id);
      reload();
    } catch {
      setError(copy.couples.errors.failed);
    }
  }

  const when = (iso: string) => `${formatCoupleDate(iso)}, ${formatCoupleTime(iso)}`;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-center gap-3">
        <Link href="/us" aria-label={copy.safetyCentre.back} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-card text-indigo shadow-soft dark:text-ink">
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <h1 className="font-display text-2xl font-bold text-indigo dark:text-ink">{c.title}</h1>
      </header>

      {error && !ending && <ErrorNote>{error}</ErrorNote>}

      {notes.length === 0 ? (
        <p className="text-muted">{c.empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {notes.map((n, i) => (
            <li key={n.id} className={cx("flex flex-col", n.mine ? "items-end" : "items-start")}>
              <div
                className={cx("w-[85%] p-3 text-ink-fixed shadow-soft", n.mine ? "bg-white" : "bg-mint-tint")}
                style={{ transform: `rotate(${n.mine ? (i % 2 ? 1 : 2) : i % 2 ? -1.5 : -2.5}deg)` }}
              >
                <p className="text-sm leading-snug">“{n.body}”</p>
                <p className="mt-1.5 text-[11px] font-bold text-ink-fixed/70">
                  {n.mine ? c.you : other.first_name} · {when(n.created_at)}
                </p>
              </div>
              {n.mine && (
                <button
                  type="button"
                  aria-label={c.deleteNote}
                  onClick={() => removeNote(n.id)}
                  className="mt-0.5 flex min-h-11 items-center gap-1 px-2 text-xs font-bold text-muted"
                >
                  <Trash2 aria-hidden className="size-3.5" />
                  {copy.couples.memories.delete}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <section aria-labelledby="story" className="flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-soft">
        <h2 id="story" className="text-[11px] font-bold tracking-wider text-muted uppercase">
          {c.story}
        </h2>
        <ol className="flex flex-col gap-3">
          {home.milestones.map((m, i) => {
            const t = milestoneText(m);
            return (
              <li key={`${m.kind}-${i}`} className="flex items-start gap-3">
                <span aria-hidden className={cx("mt-1.5 size-3 shrink-0 rounded-full", DOT[m.kind])} />
                <span className="text-sm">
                  <span className="font-bold">{t.title}</span>
                  <span className="text-muted"> · {formatCoupleDate(m.at)}</span>
                  {t.detail && <span className="block text-muted">{t.detail}</span>}
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setEnding(true)}
        className="flex min-h-16 items-center gap-3 rounded-3xl bg-card p-4 text-left shadow-soft"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lilac text-indigo">
          <LogOut aria-hidden className="size-5" />
        </span>
        <span className="flex flex-1 flex-col">
          <span className="font-bold">{c.end.row}</span>
          <span className="text-xs text-muted">{c.end.hint}</span>
        </span>
        <ChevronRight aria-hidden className="size-5 text-muted" />
      </button>

      {ending && (
        <BottomSheet
          title={c.end.row}
          onClose={() => !busy && setEnding(false)}
          footer={
            <>
              {error && <ErrorNote>{error}</ErrorNote>}
              <Button variant="trust" disabled={busy} onClick={end}>
                {busy ? c.end.ending : c.end.confirm}
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => setEnding(false)}>
                {c.end.keep}
              </Button>
            </>
          }
        >
          <h2 className="font-display text-2xl font-bold text-indigo dark:text-ink">{c.end.title}</h2>
          <p className="mt-2 text-muted">{c.end.body}</p>
        </BottomSheet>
      )}
    </div>
  );
}
