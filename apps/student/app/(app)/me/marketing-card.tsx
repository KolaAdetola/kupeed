"use client";

import { useEffect, useState } from "react";
import { copy, getMyConsents, recordConsents } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { ErrorNote, cx } from "@/components/ui";

const c = copy.legal.marketing;

/** Optional "Event & partner news". Off until the student turns it on. Every change is its own consent record. */
export function MarketingCard({ userId }: { userId: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getMyConsents(getSupabase()).then(
      (m) => setOn(Boolean(m.marketing?.granted)),
      () => {}, // optional extra: if it can't load, show nothing
    );
  }, []);

  if (on === null) return null;

  async function toggle() {
    const next = !on;
    setOn(next);
    setError(null);
    try {
      await recordConsents(getSupabase(), userId, [{ document: "marketing", granted: next }]);
    } catch {
      setOn(!next);
      setError(copy.legal.gate.saveFailed);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-h-14 items-center gap-3 rounded-3xl bg-card px-4 py-3 shadow-soft">
        <span className="flex flex-1 flex-col">
          <span id="marketing-label" className="font-bold">{c.title}</span>
          <span className="text-xs text-muted">{c.body}</span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="marketing-label"
          onClick={toggle}
          className={cx("relative h-8 w-13 shrink-0 rounded-full transition-colors after:absolute after:-inset-x-1 after:-inset-y-2 after:content-['']", on ? "bg-mint" : "bg-outline")}
        >
          <span className={cx("absolute top-1 size-6 rounded-full bg-white transition-all", on ? "left-6" : "left-1")} />
        </button>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}
