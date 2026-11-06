"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { adminCopy } from "@campus/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const c = adminCopy.insights;

/** The chart's colour: the brand indigo, and its lighter step in dark mode. Marks use currentColor. */
export const MARK_COLOR = "text-indigo dark:text-[#a9a6d6]";

/** Width of an element in pixels, kept current as it resizes. 0 until measured. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Round axis ticks (0, 10, 20, 30) that reach at least `max`. */
export function niceTicks(max: number, approxCount = 4): number[] {
  const raw = Math.max(max, 1) / approxCount;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const frac = raw / pow;
  const step = (frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10) * pow;
  const ticks: number[] = [];
  for (let v = 0; v < max + step; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}

/**
 * A card with a chart and its table twin. The table is the accessible equivalent:
 * everything a tooltip shows is also reachable here, without hovering.
 */
export function ChartCard({
  title,
  subtitle,
  chart,
  table,
  dimmed,
}: {
  title: string;
  subtitle: string;
  chart: ReactNode;
  table: ReactNode;
  dimmed?: boolean;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle>{title}</CardTitle>
          <p className="text-sm text-muted">{subtitle}</p>
        </div>
        <div role="group" aria-label={c.view.label} className="flex rounded-full bg-sunk p-1">
          {(["chart", "table"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn(
                "h-8 rounded-full px-3 text-xs font-bold",
                view === v ? "bg-card text-ink shadow-soft" : "text-muted",
              )}
            >
              {c.view[v]}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className={cn("transition-opacity", dimmed && "opacity-60")}>{view === "chart" ? chart : table}</CardContent>
    </Card>
  );
}

/** A headline number. A single value isn't a chart, so it's a tile. */
export function Tile({
  label,
  value,
  note,
  noteTone,
  icon,
  dimmed,
}: {
  label: string;
  value: string;
  note: string;
  /** Status colour for the note; always paired with an icon and the words, never colour alone. */
  noteTone?: "good" | "bad";
  icon?: ReactNode;
  dimmed?: boolean;
}) {
  return (
    <Card className={cn("flex flex-col gap-1.5 p-5 transition-opacity", dimmed && "opacity-60")}>
      <span className="text-xs font-bold tracking-wide text-muted uppercase">{label}</span>
      <span className="text-3xl font-bold">{value}</span>
      <span
        className={cn(
          "flex items-center gap-1.5 text-sm font-semibold",
          noteTone === "good" && "text-mint-deep",
          noteTone === "bad" && "text-coral-text",
          !noteTone && "text-muted",
        )}
      >
        {icon}
        {note}
      </span>
    </Card>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-sunk p-6 text-center text-sm font-semibold text-muted">{children}</p>;
}
