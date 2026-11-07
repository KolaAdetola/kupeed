"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { copy, getCoupleHome, getCoupleStatus, type CoupleHome, type CoupleStatusInfo } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import dynamic from "next/dynamic";

// Loaded the first time it's opened, so it isn't part of this page's first download.
const MatchCelebration = dynamic(() => import("@/components/match-celebration").then((m) => m.MatchCelebration), { ssr: false });

type Value = {
  /** The student's open couple (requested or active), or null. `loaded` is false until we've asked. */
  status: CoupleStatusInfo | null;
  loaded: boolean;
  refresh: () => Promise<void>;
};

const Ctx = createContext<Value>({ status: null, loaded: false, refresh: async () => {} });
export const useCouple = () => useContext(Ctx);

const seenKey = (id: string) => `kupeed:couple-struck:${id}`;
/** Only a couple that just started gets the celebration, not one opened on a new phone months later. */
const FRESH_MS = 10 * 60_000;

/**
 * Knows whether this student is in an open couple, for the tab bar, Today and the chat card. It listens for
 * changes, and plays the "Kupeed struck" animation once when a couple has just started.
 */
export function CoupleProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<CoupleStatusInfo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [celebrate, setCelebrate] = useState<CoupleHome | null>(null);

  const refresh = useCallback(async () => {
    try {
      const sb = getSupabase();
      const { data } = await sb.auth.getSession();
      if (!data.session) {
        setStatus(null);
        return;
      }
      const next = await getCoupleStatus(sb);
      setStatus(next);
      if (next?.status === "active" && next.started_at && Date.now() - Date.parse(next.started_at) < FRESH_MS) {
        let seen = false;
        try {
          seen = localStorage.getItem(seenKey(next.couple_id)) === "1";
          if (!seen) localStorage.setItem(seenKey(next.couple_id), "1");
        } catch {
          /* private window: the animation may play again, which is harmless */
        }
        if (!seen) setCelebrate(await getCoupleHome(sb));
      }
    } catch {
      /* not signed in, offline, or the migration isn't applied: behave as if there's no couple */
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    refresh();
    const sb = getSupabase();
    // Row-level security means we only hear about couples we're in.
    const channel = sb
      .channel("my-couple")
      .on("postgres_changes", { event: "*", schema: "public", table: "couples" }, () => {
        refresh();
      })
      .subscribe();
    return () => {
      sb.removeChannel(channel);
    };
  }, [refresh]);

  const value = useMemo(() => ({ status, loaded, refresh }), [status, loaded, refresh]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {celebrate && (
        <MatchCelebration
          other={celebrate.other}
          matchId={celebrate.couple.match_id}
          onClose={() => setCelebrate(null)}
          text={{
            title: copy.match.title,
            body: copy.couples.struck.body(celebrate.other.first_name),
            action: copy.couples.struck.open,
            href: "/us",
            close: copy.couples.struck.stay,
          }}
        />
      )}
    </Ctx.Provider>
  );
}
