"use client";

import { useEffect, useState } from "react";
import { copy, getMyReports, type MyReport } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { ErrorNote, Spinner } from "@/components/ui";
import { SafetyHeader } from "../safety-ui";

const c = copy.safetyCentre;

const dateOf = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function MyReportsPage() {
  const [reports, setReports] = useState<MyReport[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getMyReports(getSupabase()).then(setReports, () => setFailed(true));
  }, []);

  return (
    <div className="flex flex-col gap-5">
      <SafetyHeader title={c.reports.title} back="/safety" />
      <p className="text-muted">{c.reports.intro}</p>
      {failed ? (
        <ErrorNote>{c.loadFailed}</ErrorNote>
      ) : !reports ? (
        <Spinner />
      ) : reports.length === 0 ? (
        <p className="text-muted">{c.reports.empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {reports.map((r) => (
            <li key={r.ref} className="flex flex-col gap-1 rounded-3xl bg-card p-4 shadow-soft">
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-bold">{c.reports.ref(r.ref)}</span>
                <span className="text-sm font-bold text-indigo dark:text-ink">{c.reports.status[r.status]}</span>
              </span>
              <span className="text-sm">{r.reason}</span>
              <span className="text-xs text-muted">{c.reports.sent(dateOf(r.submitted_at))}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
