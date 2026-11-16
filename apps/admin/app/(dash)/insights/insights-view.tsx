"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { adminCopy, adminSafetyInsights, type AdminSafetyInsights } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useCampus } from "@/components/campus-context";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Tile } from "./chart-ui";
import { OffendersTable } from "./offenders-table";
import { PacingSection } from "./pacing-section";
import { ReasonsChart } from "./reasons-chart";
import { ResponseChart } from "./response-chart";

const c = adminCopy.insights;
const PERIODS = [7, 30, 90] as const;
const TARGET = c.targetHours;

export function InsightsView() {
  const [days, setDays] = useState<number>(30);
  const { campusId, loading: campusLoading } = useCampus();
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<AdminSafetyInsights | null>(null);
  const [loadedDays, setLoadedDays] = useState<number | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (campusLoading) return;
    adminSafetyInsights(getSupabase(), days, campusId).then(
      (d) => {
        if (cancelled) return;
        setData(d);
        setLoadedDays(days);
        setError(false);
      },
      () => !cancelled && setError(true),
    );
    return () => {
      cancelled = true;
    };
  }, [days, attempt, campusId, campusLoading]);

  // While new numbers load, keep the old ones on screen, faded: no flash, no layout jump.
  const refreshing = data !== null && loadedDays !== days && !error;

  const median = data?.median_first_response_hours ?? null;
  const resolved = data?.resolved_within_24h_pct ?? null;
  const perActive = data?.reports_per_100_active ?? null;

  return (
    <>
      <PageHeader title={c.title} subtitle={c.subtitle} />

      {/* One filter row, above everything it scopes. */}
      <div className="mb-5 flex flex-col gap-2">
        <div role="group" aria-label={c.period.label} className="flex flex-wrap gap-2">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={days === p}
              onClick={() => setDays(p)}
              className={cn(
                "h-10 rounded-full px-4 text-sm font-bold",
                days === p ? "bg-primary text-primary-foreground" : "bg-card text-ink ring-1 ring-line",
              )}
            >
              {c.period.options[p]}
            </button>
          ))}
          {refreshing && (
            <span role="status" className="flex items-center px-2 text-sm text-muted">
              {c.refreshing}
            </span>
          )}
        </div>
        <p className="text-sm text-muted">{c.period.note}</p>
      </div>

      {error && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md bg-coral-tint p-3">
          <p role="alert" className="text-sm font-semibold text-ink-fixed">
            {c.loadFailed}
          </p>
          <Button size="sm" variant="outline" onClick={() => setAttempt((a) => a + 1)}>
            {c.retry}
          </Button>
        </div>
      )}

      {!data ? (
        !error && <p className="text-muted">{c.loading}</p>
      ) : (
        <div className="flex flex-col gap-4" aria-busy={refreshing}>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-4">
            <Tile
              dimmed={refreshing}
              label={c.kpi.median.label}
              value={median === null ? c.noData : c.kpi.median.value(median)}
              note={median === null ? c.kpi.median.none : median <= TARGET ? c.kpi.median.within(TARGET) : c.kpi.median.over(TARGET)}
              noteTone={median === null ? undefined : median <= TARGET ? "good" : "bad"}
              icon={
                median === null ? undefined : median <= TARGET ? (
                  <CheckCircle2 aria-hidden className="size-4" />
                ) : (
                  <AlertTriangle aria-hidden className="size-4" />
                )
              }
            />
            <Tile
              dimmed={refreshing}
              label={c.kpi.resolved.label}
              value={resolved === null ? c.noData : c.kpi.resolved.value(resolved)}
              note={resolved === null ? c.kpi.resolved.none : c.kpi.resolved.note}
            />
            <Tile
              dimmed={refreshing}
              label={c.kpi.perActive.label}
              value={perActive === null ? c.noData : c.kpi.perActive.value(perActive)}
              note={perActive === null ? c.kpi.perActive.none : c.kpi.perActive.note(days)}
            />
          </div>

          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(440px,100%),1fr))] gap-4">
            <ReasonsChart reasons={data.reasons} days={loadedDays ?? days} dimmed={refreshing} />
            <ResponseChart weeks={data.response_weekly} />
          </div>

          <OffendersTable rows={data.repeat_offenders} />
        </div>
      )}

      <PacingSection days={days} campusId={campusId} campusLoading={campusLoading} />
    </>
  );
}
