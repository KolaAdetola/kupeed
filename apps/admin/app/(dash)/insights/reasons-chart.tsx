"use client";

import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { adminCopy, type AdminSafetyInsights } from "@campus/shared";
import { cn } from "@/lib/utils";
import { ChartCard, EmptyNote, MARK_COLOR } from "./chart-ui";

const c = adminCopy.insights.reasons;

type Reason = AdminSafetyInsights["reasons"][number];

/** How the share of reports changed against the period before, in plain words. */
function changeOf(r: Reason): { text: string; icon: typeof Minus } {
  if (r.pct === null || r.prev_pct === null) return { text: c.noPrev, icon: Minus };
  const pts = r.pct - r.prev_pct;
  if (pts === 0) return { text: c.same, icon: Minus };
  return pts > 0 ? { text: c.up(pts), icon: ArrowUp } : { text: c.down(Math.abs(pts)), icon: ArrowDown };
}

/**
 * Ranked horizontal bars: one series, so one colour for every bar (colour never
 * re-encodes the length). The change is neutral grey text: more reports of one
 * kind isn't automatically good or bad, so it gets no status colour.
 */
export function ReasonsChart({ reasons, days, dimmed }: { reasons: Reason[]; days: number; dimmed?: boolean }) {
  const rows = reasons.filter((r) => r.count > 0);
  const max = Math.max(1, ...rows.map((r) => r.count));
  const BAR_SHARE = 78; // leave room at the tip for the value

  const chart =
    rows.length === 0 ? (
      <EmptyNote>{c.empty}</EmptyNote>
    ) : (
      <ul className="flex flex-col gap-1" aria-label={c.title}>
        {rows.map((r) => {
          const width = (r.count / max) * BAR_SHARE;
          const change = changeOf(r);
          const Icon = change.icon;
          return (
            <li
              key={r.category}
              tabIndex={0}
              className="group relative flex flex-col gap-1.5 rounded-xl px-2 py-2.5 outline-none hover:bg-sunk focus-visible:bg-sunk focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-semibold">{r.category}</span>
                <span className="flex shrink-0 items-center gap-1 text-xs text-muted">
                  <Icon aria-hidden className="size-3.5" />
                  <span className="sr-only">{change.text}</span>
                  {r.pct !== null && r.prev_pct !== null && r.pct !== r.prev_pct && (
                    <span aria-hidden>{Math.abs(r.pct - r.prev_pct)} pts</span>
                  )}
                </span>
              </div>

              <div className="relative h-4">
                {/* Thin bar, square at the baseline, 4px rounded at the data end. */}
                <div
                  className={cn("absolute top-0 left-0 h-4 min-w-1 rounded-r-[4px] bg-current transition group-hover:brightness-125", MARK_COLOR)}
                  style={{ width: `${width}%` }}
                />
                <span className="absolute top-1/2 -translate-y-1/2 text-sm font-bold" style={{ left: `calc(${width}% + 8px)` }}>
                  {r.count}
                </span>
              </div>

              {/* Same details on hover and on keyboard focus. */}
              <div
                role="tooltip"
                className="pointer-events-none absolute right-2 bottom-full z-10 hidden w-max max-w-64 rounded-xl bg-card p-3 text-sm shadow-lifted group-hover:block group-focus-visible:block"
              >
                <p className="font-bold">{c.count(r.count)}</p>
                {r.pct !== null && <p className="text-muted">{c.share(r.pct)}</p>}
                <p className="text-muted">{change.text}</p>
              </div>
            </li>
          );
        })}
      </ul>
    );

  const table = (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-xs tracking-wide text-muted uppercase">
            <th className="py-2 pr-3 font-bold">{c.tableReason}</th>
            <th className="px-3 py-2 text-right font-bold">{c.tableCount}</th>
            <th className="px-3 py-2 text-right font-bold">{c.tableShare}</th>
            <th className="py-2 pl-3 text-right font-bold">{c.tablePrev}</th>
          </tr>
        </thead>
        <tbody>
          {reasons.map((r) => (
            <tr key={r.category} className="border-t border-line">
              <th scope="row" className="py-2.5 pr-3 font-semibold">{r.category}</th>
              <td className="px-3 py-2.5 text-right tabular-nums">{r.count}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{r.pct === null ? "—" : `${r.pct}%`}</td>
              <td className="py-2.5 pl-3 text-right tabular-nums">{r.prev_pct === null ? "—" : `${r.prev_pct}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return <ChartCard title={c.title} subtitle={c.subtitle(days)} chart={chart} table={table} dimmed={dimmed} />;
}
