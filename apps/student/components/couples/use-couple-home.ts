"use client";

import { useCallback, useEffect, useState } from "react";
import { getCoupleHome, type CoupleHome } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";

export type HomeLoad = "loading" | "ready" | "none" | "error";

/** The couple's home data (couple, both cards, next date, notes, milestones). `coupleId` opens an ended couple's kept memories. */
export function useCoupleHome(coupleId?: string) {
  const [home, setHome] = useState<CoupleHome | null>(null);
  const [status, setStatus] = useState<HomeLoad>("loading");
  const [me, setMe] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const sb = getSupabase();
      const { data } = await sb.auth.getUser();
      if (!data.user) throw new Error("Signed out");
      setMe(data.user.id);
      const h = await getCoupleHome(sb, coupleId);
      setHome(h);
      setStatus(h ? "ready" : "none");
    } catch {
      setStatus((cur) => (cur === "ready" ? cur : "error"));
    }
  }, [coupleId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load]);

  return { home, status, me, reload: load, retry: () => { setStatus("loading"); load(); } };
}
