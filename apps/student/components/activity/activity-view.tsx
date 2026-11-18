"use client";

import { useCallback, useEffect, useState } from "react";
import {
  copy,
  friendlyError,
  getMyActivity,
  withdrawConnectionRequest,
  withdrawInterest,
  type ActivityPerson,
  type ActivityRequest,
  type MyActivity,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { requestSignedUrls } from "@/lib/use-signed-urls";
import { ProfilePhoto } from "@/components/profile-photo";
import { BottomSheet } from "@/components/bottom-sheet";
import { MatchesSkeleton } from "@/components/skeletons";
import { useToast } from "@/components/toast";
import { Button, ErrorNote } from "@/components/ui";

const c = copy.activity;

type Pending = { kind: "interest"; person: ActivityPerson } | { kind: "request"; person: ActivityRequest };

/**
 * What YOU have sent: the people you said Interested to (not matched yet) and the requests you sent by handle. Only your own
 * actions. Never who's into you, never whether they've seen you, and a declined request looks the same as a waiting one.
 * Withdrawing is silent: nobody is told.
 */
export function ActivityView() {
  const [data, setData] = useState<MyActivity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const { show, region } = useToast(2400);

  const load = useCallback(() => {
    getMyActivity(getSupabase()).then(
      (next) => {
        requestSignedUrls([...next.interested, ...next.requests].map((p) => p.photo?.thumb ?? p.photo?.path));
        setData(next);
      },
      (e) => setError(friendlyError(e)),
    );
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function withdraw() {
    if (!confirming || !data) return;
    setBusy(true);
    try {
      if (confirming.kind === "interest") {
        await withdrawInterest(getSupabase(), confirming.person.user_id);
        setData({ ...data, interested: data.interested.filter((p) => p.user_id !== confirming.person.user_id) });
      } else {
        await withdrawConnectionRequest(getSupabase(), confirming.person.request_id);
        setData({ ...data, requests: data.requests.filter((p) => p.request_id !== confirming.person.request_id) });
      }
      setConfirming(null);
      show(c.withdrawn);
    } catch (e) {
      setConfirming(null);
      setError(friendlyError(e, c.failed));
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <MatchesSkeleton />;

  return (
    <div className="flex flex-col gap-7">
      <p className="text-sm text-muted">{c.intro}</p>
      {error && <ErrorNote>{error}</ErrorNote>}

      <Section id="activity-interested" title={c.interested.title} intro={c.interested.intro} empty={c.interested.empty}>
        {data.interested.map((p) => (
          <Row key={p.user_id} person={p} onWithdraw={() => setConfirming({ kind: "interest", person: p })} />
        ))}
      </Section>

      <Section id="activity-requests" title={c.requests.title} intro={c.requests.intro} empty={c.requests.empty}>
        {data.requests.map((p) => (
          <Row key={p.request_id} person={p} handle={p.handle} onWithdraw={() => setConfirming({ kind: "request", person: p })} />
        ))}
      </Section>

      {confirming && (
        <BottomSheet
          title={confirming.kind === "interest" ? c.confirm.interestTitle(confirming.person.first_name) : c.confirm.requestTitle(confirming.person.first_name)}
          onClose={() => !busy && setConfirming(null)}
        >
          <div className="flex flex-col gap-4 pb-2">
            <p className="text-muted">{confirming.kind === "interest" ? c.confirm.body : c.confirm.requestBody}</p>
            <Button onClick={withdraw} disabled={busy}>
              {c.confirm.yes}
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(null)} disabled={busy}>
              {c.confirm.no}
            </Button>
          </div>
        </BottomSheet>
      )}
      {region}
    </div>
  );
}

function Section({ id, title, intro, empty, children }: { id: string; title: string; intro: string; empty: string; children: React.ReactNode[] }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 id={id} className="text-xs font-bold tracking-wider text-muted uppercase">
          {title}
        </h2>
        <p className="text-sm text-muted">{intro}</p>
      </div>
      {children.length === 0 ? <p className="rounded-2xl bg-sunk px-4 py-3 text-sm text-muted">{empty}</p> : <ul className="flex flex-col gap-3">{children}</ul>}
    </section>
  );
}

function Row({ person, handle, onWithdraw }: { person: ActivityPerson; handle?: string | null; onWithdraw: () => void }) {
  const meta = [handle ? `@${handle}` : null, person.course, person.year_level].filter(Boolean).join(" · ");
  return (
    <li className="flex items-center gap-3 rounded-3xl bg-card p-3 shadow-soft">
      <ProfilePhoto photo={person.photo} className="size-14 shrink-0 rounded-full" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-bold">{person.first_name}</span>
        {meta && <span className="truncate text-sm text-muted">{meta}</span>}
        <span className="text-xs font-semibold text-muted">{c.waiting}</span>
      </div>
      <button
        type="button"
        onClick={onWithdraw}
        aria-label={c.withdrawLabel(person.first_name)}
        className="min-h-11 shrink-0 rounded-full px-4 text-sm font-bold ring-2 ring-outline"
      >
        {c.withdraw}
      </button>
    </li>
  );
}
