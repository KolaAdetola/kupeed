"use client";

import { useEffect, useState } from "react";
import { adminBatchStats, adminCopy, type BatchStats } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tile } from "./chart-ui";

const c = adminCopy.pacing;

/** How students use their batches: batches per day, how often the cap is reached, how often a feed came back empty and why. */
export function PacingSection({ days, campusId, campusLoading }: { days: number; campusId: string | null; campusLoading: boolean }) {
  const [data, setData] = useState<BatchStats | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (campusLoading) return;
    let cancelled = false;
    adminBatchStats(getSupabase(), days, campusId).then(
      (d) => {
        if (cancelled) return;
        setData(d);
        setError(false);
      },
      () => !cancelled && setError(true),
    );
    return () => {
      cancelled = true;
    };
  }, [days, campusId, campusLoading, attempt]);

  return (
    <section aria-labelledby="pacing-title" className="mt-8 flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="pacing-title" className="font-display text-2xl font-semibold text-indigo dark:text-ink">
          {c.title}
        </h2>
        <p className="text-sm text-muted">{c.intro}</p>
      </div>

      {error && (
        <div className="flex flex-wrap items-center gap-3 rounded-md bg-coral-tint p-3">
          <p role="alert" className="text-sm font-semibold text-ink-fixed">
            {c.failed}
          </p>
          <Button size="sm" variant="outline" onClick={() => setAttempt((a) => a + 1)}>
            {c.retry}
          </Button>
        </div>
      )}

      {!data ? (
        !error && <p className="text-muted">{c.loading}</p>
      ) : (
        <>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-4">
            <Tile
              label={c.avg.label}
              value={data.avg_batches_per_active_day === null ? "—" : String(data.avg_batches_per_active_day)}
              note={data.avg_batches_per_active_day === null ? c.avg.none : c.avg.note(data.max_batches_per_day)}
            />
            <Tile
              label={c.atMax.label}
              value={data.share_at_daily_max_pct === null ? "—" : c.atMax.value(data.share_at_daily_max_pct)}
              note={data.share_at_daily_max_pct === null ? c.atMax.none : c.atMax.note}
            />
            <Tile
              label={c.empty.label}
              value={data.empty_pct === null ? "—" : c.empty.value(data.empty_pct)}
              note={data.empty_pct === null ? c.empty.none : c.empty.note(data.empty_total, data.opens)}
            />
            <Tile
              label={c.pool.label}
              value={data.empty_pool_pct === null ? "—" : c.pool.value(data.empty_pool_pct)}
              note={data.empty_pool_pct === null ? c.pool.none : c.pool.note}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{c.reasons.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-4 text-sm">
                {[
                  [c.reasons.wait, data.empty_refill_wait],
                  [c.reasons.max, data.empty_daily_max],
                  [c.reasons.pool, data.empty_pool],
                ].map(([label, n]) => (
                  <div key={label as string}>
                    <dt className="text-muted">{label}</dt>
                    <dd className="text-xl font-bold">{n}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>

          {data.per_day.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>{c.byDay.title}</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-sm">
                  <thead>
                    <tr className="text-xs font-bold tracking-wide text-muted uppercase">
                      <th className="py-2 pr-3">{c.byDay.day}</th>
                      <th className="py-2 pr-3">{c.byDay.opens}</th>
                      <th className="py-2 pr-3">{c.byDay.built}</th>
                      <th className="py-2">{c.byDay.empty}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.per_day.map((d) => (
                      <tr key={d.day} className="border-t border-line">
                        <td className="py-2 pr-3 whitespace-nowrap">{new Date(d.day).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}</td>
                        <td className="py-2 pr-3">{d.opens}</td>
                        <td className="py-2 pr-3">{d.built}</td>
                        <td className="py-2">{d.empty_refill_wait + d.empty_daily_max + d.empty_pool}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </section>
  );
}
