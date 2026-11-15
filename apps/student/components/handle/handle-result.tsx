"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RpcError, copy, friendlyError, sendConnectionRequest, type HandleCard } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { ProfilePhoto } from "@/components/profile-photo";
import { Button, ErrorNote } from "@/components/ui";

const c = copy.handle.find;

/** The small card a handle search returns (first name, photo, course, year) and the Connect button. Declined looks the same as sent. */
export function HandleResult({ card }: { card: HandleCard }) {
  const router = useRouter();
  const [sent, setSent] = useState(card.request === "sent");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    setBusy(true);
    setError(null);
    try {
      const r = await sendConnectionRequest(getSupabase(), card.user_id);
      if (r.status === "matched" && r.match_id) router.push(`/matches/${r.match_id}`);
      else setSent(true);
    } catch (e) {
      const hint = e instanceof RpcError ? e.hint : undefined;
      setError(hint === "too_many_pending" ? c.tooManyPending : hint === "rate_limited" ? c.rateLimited : friendlyError(e, c.failed));
    } finally {
      setBusy(false);
    }
  }

  const meta = [card.course, card.year_level].filter(Boolean).join(" · ");
  return (
    <div className="flex flex-col gap-4 rounded-3xl bg-card p-4 shadow-soft">
      <div className="flex items-center gap-4">
        <ProfilePhoto photo={card.photo} className="size-20 shrink-0 rounded-2xl" />
        <div className="flex min-w-0 flex-col">
          <span className="font-display truncate text-xl font-bold">{card.first_name}</span>
          <span className="truncate text-sm text-muted">@{card.handle}</span>
          {meta && <span className="truncate text-sm text-muted">{meta}</span>}
        </div>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {card.match_id ? (
        <>
          <p className="text-sm font-semibold">{c.matched}</p>
          <Link href={`/matches/${card.match_id}`} className="flex h-14 items-center justify-center rounded-full bg-coral font-bold text-ink-fixed">
            {c.openChat}
          </Link>
        </>
      ) : card.request === "incoming" ? (
        <p className="rounded-2xl bg-sunk p-3 text-sm font-semibold">{c.incoming}</p>
      ) : sent ? (
        <div className="flex flex-col gap-1">
          <p role="status" className="font-bold">{c.sent}</p>
          <p className="text-sm text-muted">{c.sentNote}</p>
        </div>
      ) : (
        <Button onClick={connect} disabled={busy}>
          {busy ? c.sending : c.connect}
        </Button>
      )}
    </div>
  );
}
