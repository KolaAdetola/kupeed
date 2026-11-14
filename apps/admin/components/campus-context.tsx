"use client";

import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { adminCopy, adminListCampuses, type AdminCampus, type StaffRole } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";

const c = adminCopy.campusBar;
const STORE = "kupeed-admin-campus";

type Ctx = {
  /** The campuses I can see: all of them for an admin, mine for everyone else. */
  campuses: AdminCampus[];
  loading: boolean;
  failed: boolean;
  /** The campus the screens are showing. null means "all campuses" (admins only). */
  campusId: string | null;
  campus: AdminCampus | null;
  setCampusId: (id: string | null) => void;
  reload: () => void;
  /** True when the screen needs ONE campus and none is chosen (an admin looking at "All campuses"). */
  needsChoice: boolean;
};

const CampusContext = createContext<Ctx | null>(null);

export function useCampus() {
  const x = use(CampusContext);
  if (!x) throw new Error("useCampus must be used inside <CampusProvider>");
  return x;
}

/** The campuses this staff member can see, and which one the dashboard is showing. Remembered between visits. */
export function CampusProvider({ role, children }: { role: StaffRole; children: ReactNode }) {
  const [campuses, setCampuses] = useState<AdminCampus[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [choice, setChoice] = useState<string | null | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const isAdmin = role === "admin";

  useEffect(() => {
    let alive = true;
    adminListCampuses(getSupabase()).then(
      (list) => {
        if (!alive) return;
        setCampuses(list);
        setFailed(false);
        setLoading(false);
      },
      () => {
        if (!alive) return;
        setFailed(true);
        setLoading(false);
      },
    );
    return () => {
      alive = false;
    };
  }, [attempt]);

  // Start from what was chosen last time, if it's still one of mine.
  useEffect(() => {
    if (loading || choice !== undefined) return;
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(STORE);
    } catch {
      /* private window */
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once when the campuses arrive
    if (saved === "all" && isAdmin) setChoice(null);
    else if (saved && campuses.some((x) => x.id === saved)) setChoice(saved);
    else setChoice(isAdmin ? null : (campuses[0]?.id ?? null));
  }, [loading, choice, campuses, isAdmin]);

  const setCampusId = useCallback(
    (id: string | null) => {
      setChoice(id);
      try {
        localStorage.setItem(STORE, id ?? "all");
      } catch {
        /* private window */
      }
    },
    [],
  );

  const campusId = choice === undefined ? null : choice;
  const value = useMemo<Ctx>(
    () => ({
      campuses,
      loading: loading || choice === undefined,
      failed,
      campusId,
      campus: campuses.find((x) => x.id === campusId) ?? null,
      setCampusId,
      reload: () => setAttempt((n) => n + 1),
      needsChoice: campusId === null,
    }),
    [campuses, loading, choice, failed, campusId, setCampusId],
  );

  return <CampusContext value={value}>{children}</CampusContext>;
}

/** The select at the top of every screen. Hidden when there's only one campus to show. */
export function CampusBar({ role }: { role: StaffRole }) {
  const { campuses, campusId, setCampusId, failed, loading, reload } = useCampus();
  const isAdmin = role === "admin";
  if (loading) return null;
  if (failed) {
    return (
      <div className="mb-5 flex items-center gap-3 text-sm text-muted">
        <span>{c.loadFailed}</span>
        <button type="button" onClick={reload} className="font-bold text-coral-deep underline underline-offset-4">
          {c.retry}
        </button>
      </div>
    );
  }
  if (campuses.length === 0) {
    return <p className="mb-5 rounded-xl bg-sunny-tint px-4 py-3 text-sm font-semibold text-ink-fixed">{c.noneAssigned}</p>;
  }
  if (campuses.length === 1 && !isAdmin) {
    return <p className="mb-5 text-sm text-muted">{c.label}: <span className="font-bold text-ink">{campuses[0].short_name}</span></p>;
  }
  return (
    <div className="mb-5 flex items-center gap-3">
      <label htmlFor="campus-bar" className="text-sm font-semibold text-muted">
        {c.label}
      </label>
      <select
        id="campus-bar"
        value={campusId ?? ""}
        onChange={(e) => setCampusId(e.target.value || null)}
        className="h-11 rounded-xl bg-card px-3 text-sm font-bold text-ink ring-1 ring-line"
      >
        {isAdmin && <option value="">{c.all}</option>}
        {campuses.map((x) => (
          <option key={x.id} value={x.id}>
            {x.short_name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** For screens that edit one campus: say so when nothing is chosen. */
export function ChooseCampus() {
  return <p className="text-muted">{c.choose}</p>;
}
