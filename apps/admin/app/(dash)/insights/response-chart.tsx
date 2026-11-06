"use client";

import { useState } from "react";
import { adminCopy, type AdminSafetyInsights } from "@campus/shared";
import { cn } from "@/lib/utils";
import { ChartCard, EmptyNote, MARK_COLOR, niceTicks, useWidth } from "./chart-ui";

const c = adminCopy.insights.response;
const TARGET = adminCopy.insights.targetHours;
const HEIGHT = 240; // plot plus the x-axis band, so labels are never cut off
const M = { top: 28, right: 20, bottom: 30, left: 40 };

type Week = AdminSafetyInsights["response_weekly"][number];

const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-NG", { day: "numeric", month: "short" });

export function ResponseChart({ weeks, dimmed }: { weeks: Week[]; dimmed?: boolean }) {
  const chart = weeks.some((w) => w.median_hours !== null) ? <LineChart weeks={weeks} /> : <EmptyNote>{c.allEmpty}</EmptyNote>;

  const table = (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-xs tracking-wide text-muted uppercase">
            <th className="py-2 pr-3 font-bold">{c.tableWeek}</th>
            <th className="py-2 pl-3 text-right font-bold">{c.tableMedian}</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w.week} className="border-t border-line">
              <th scope="row" className="py-2.5 pr-3 font-semibold">{dayLabel(w.week)}</th>
              <td className="py-2.5 pl-3 text-right tabular-nums">
                {w.median_hours === null ? "—" : c.hours(w.median_hours)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return <ChartCard title={c.title} subtitle={c.subtitle} chart={chart} table={table} dimmed={dimmed} />;
}

/**
 * One series over time against a fixed target. A crosshair snaps to the nearest week
 * and a single tooltip reads it out. Weeks with nothing picked up leave a gap in the
 * line rather than a misleading zero.
 */
function LineChart({ weeks }: { weeks: Week[] }) {
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const n = weeks.length;
  const innerW = Math.max(0, width - M.left - M.right);
  const innerH = HEIGHT - M.top - M.bottom;
  const band = innerW / n;

  const maxValue = Math.max(TARGET, ...weeks.map((w) => w.median_hours ?? 0));
  const ticks = niceTicks(maxValue * 1.1);
  const yMax = ticks[ticks.length - 1];

  const x = (i: number) => M.left + band * (i + 0.5);
  const y = (v: number) => M.top + innerH * (1 - v / yMax);

  // Consecutive weeks with data form one line; a week without data breaks it.
  const runs: { i: number; v: number }[][] = [];
  let run: { i: number; v: number }[] = [];
  weeks.forEach((w, i) => {
    if (w.median_hours === null) {
      if (run.length) runs.push(run);
      run = [];
    } else {
      run.push({ i, v: w.median_hours });
    }
  });
  if (run.length) runs.push(run);

  const lastIndex = weeks.map((_, i) => i).reverse().find((i) => weeks[i].median_hours !== null);
  const lastValue = lastIndex === undefined ? null : weeks[lastIndex].median_hours;
  const labelEvery = band < 52 ? 2 : 1; // thin the x labels on narrow screens

  const hovered = hover === null ? null : weeks[hover];

  return (
    <div ref={wrapRef} className="relative">
      {width > 0 && (
        <>
          <svg
            width={width}
            height={HEIGHT}
            role="group"
            aria-label={c.summary(lastValue === null ? c.noResponses : c.hours(lastValue))}
            className="block overflow-visible"
            onPointerLeave={() => setHover(null)}
          >
            {/* Hairline gridlines and y ticks, one step off the surface. */}
            {ticks.map((t) => (
              <g key={t}>
                <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} className="stroke-line" strokeWidth={1} />
                <text x={M.left - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" className="fill-muted text-xs">
                  {t}
                </text>
              </g>
            ))}

            {/* The target: a reference line, labelled directly. */}
            <line x1={M.left} x2={width - M.right} y1={y(TARGET)} y2={y(TARGET)} className="stroke-muted" strokeWidth={1.5} />
            <text x={M.left + 4} y={y(TARGET) - 6} className="fill-muted text-xs font-semibold">
              {c.targetLabel(TARGET)}
            </text>

            {weeks.map((w, i) =>
              i % labelEvery === 0 ? (
                <text key={w.week} x={x(i)} y={HEIGHT - 8} textAnchor="middle" className="fill-muted text-xs">
                  {dayLabel(w.week)}
                </text>
              ) : null,
            )}

            {/* Hit layer: each week's full-height band, much bigger than any dot. */}
            {weeks.map((w, i) => (
              <rect
                key={w.week}
                x={M.left + band * i}
                y={M.top}
                width={band}
                height={innerH}
                fill="transparent"
                onPointerEnter={() => setHover(i)}
                onPointerMove={() => setHover(i)}
                onPointerDown={() => setHover(i)}
              />
            ))}

            {hover !== null && (
              <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + innerH} className="stroke-muted" strokeWidth={1} />
            )}

            <g className={MARK_COLOR}>
              {runs.map(
                (r) =>
                  r.length > 1 && (
                    <polyline
                      key={r[0].i}
                      points={r.map((p) => `${x(p.i)},${y(p.v)}`).join(" ")}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  ),
              )}

              {/* Markers: 9px dots with a 2px ring in the surface colour, each focusable. */}
              {weeks.map((w, i) =>
                w.median_hours === null ? null : (
                  <g
                    key={w.week}
                    tabIndex={0}
                    role="img"
                    aria-label={`${c.weekOf(dayLabel(w.week))}: ${c.hours(w.median_hours)}`}
                    className="outline-none"
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                    onPointerEnter={() => setHover(i)}
                  >
                    <circle cx={x(i)} cy={y(w.median_hours)} r={12} fill="transparent" />
                    {hover === i && <circle cx={x(i)} cy={y(w.median_hours)} r={9} fill="currentColor" opacity={0.18} />}
                    <circle
                      cx={x(i)}
                      cy={y(w.median_hours)}
                      r={hover === i ? 5.5 : 4.5}
                      fill="currentColor"
                      className="stroke-card"
                      strokeWidth={2}
                    />
                  </g>
                ),
              )}
            </g>

            {/* One direct label, on the latest value. */}
            {lastIndex !== undefined && lastValue !== null && hover !== lastIndex && (
              <text
                x={x(lastIndex)}
                y={y(lastValue) - 14}
                textAnchor={x(lastIndex) > width - 48 ? "end" : "middle"}
                className="fill-ink text-xs font-bold"
              >
                {c.hours(lastValue)}
              </text>
            )}
          </svg>

          {hovered && hover !== null && (
            <div
              aria-hidden
              className="pointer-events-none absolute top-0 z-10 w-max max-w-56 rounded-xl bg-card p-3 text-sm shadow-lifted"
              style={{ left: Math.min(Math.max(x(hover), 80), width - 80), transform: "translateX(-50%)" }}
            >
              <p className="text-xs text-muted">{c.weekOf(dayLabel(hovered.week))}</p>
              {hovered.median_hours === null ? (
                <p className="font-bold">{c.noResponses}</p>
              ) : (
                <p className="flex items-center gap-2">
                  <span className={cn("inline-block h-0.5 w-4 rounded bg-current", MARK_COLOR)} />
                  <span className="font-bold">{c.hours(hovered.median_hours)}</span>
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
