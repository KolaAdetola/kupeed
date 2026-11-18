"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BadgeCheck, Clock, Repeat } from "lucide-react";
import { adminCopy, adminOverview, adminPhotoStuck, adminReach, type AdminOverview, type AdminReach } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useCampus } from "@/components/campus-context";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function Overview() {
  const { campusId, campus, loading: campusLoading } = useCampus();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  // null = not loaded yet, "unavailable" = the migration isn't applied (or the call failed): the rest still works.
  const [reach, setReach] = useState<AdminReach | null | "unavailable">(null);
  const [stuck, setStuck] = useState<{ no_photo: number; finished_setup: number; gate_on: boolean } | null>(null);

  useEffect(() => {
    if (campusLoading) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new campus starts from a blank page
    setData(null);
    setReach(null);
    setError(null);
    adminOverview(getSupabase(), 30, campusId).then(setData, (e: Error) => setError(e.message));
    adminReach(getSupabase(), campusId).then(setReach, () => setReach("unavailable"));
    setStuck(null);
    adminPhotoStuck(getSupabase(), campusId).then(setStuck, () => setStuck(null)); // hidden until the migration is in
  }, [campusId, campusLoading]);

  if (error) return <p role="alert" className="rounded-md bg-coral-tint p-4 font-semibold text-ink-fixed">{error}</p>;
  if (!data) return <p className="text-muted">Loading overview…</p>;

  const kpis: { label: string; value: number | string; note: string; tone: string }[] = [
    { label: "Verified users", value: data.verified_users, note: `+${data.verified_last_7d} this week`, tone: "" },
    { label: "Pending verifications", value: data.pending_verifications, note: `${data.pending_over_sla} over 24h`, tone: "bg-sunny-tint text-ink-fixed" },
    { label: "New reports · 24h", value: data.reports_24h, note: `${data.high_open} high severity open`, tone: "bg-coral-tint text-ink-fixed" },
    { label: "Active chats · 7d", value: data.active_chats_7d, note: "matches with messages", tone: "" },
    { label: "Matches per day", value: data.matches_per_day, note: "30-day average", tone: "" },
  ];
  if (stuck) {
    const ps = adminCopy.photoStuck;
    kpis.push({
      label: ps.label,
      value: stuck.no_photo,
      note: stuck.gate_on ? ps.note(stuck.finished_setup) : ps.noteOff,
      tone: stuck.no_photo > 0 ? "bg-sunny-tint text-ink-fixed" : "",
    });
  }
  const rc = adminCopy.reach;
  if (reach && reach !== "unavailable") {
    kpis.push(
      {
        label: rc.noMatch.label,
        value: reach.no_match_14d_pct === null ? "–" : `${reach.no_match_14d_pct}%`,
        note: rc.noMatch.note(reach.cohort_size),
        tone: "",
      },
      {
        label: rc.median.label,
        value: reach.median_impressions_7d === null ? "–" : reach.median_impressions_7d,
        note: rc.median.note(reach.unseen_7d),
        tone: "",
      },
    );
  }

  const attention = [
    data.high_unassigned > 0 && {
      icon: AlertTriangle, tone: "bg-coral-deep text-white", href: "/reports",
      title: `${data.high_unassigned} high-severity report${data.high_unassigned > 1 ? "s" : ""} unassigned`,
      body: data.oldest_high_unassigned_at ? `Oldest opened ${new Date(data.oldest_high_unassigned_at).toLocaleString("en-NG")}` : "",
    },
    data.pending_over_sla > 0 && {
      icon: Clock, tone: "bg-sunny text-ink-fixed", href: "/verification",
      title: `${data.pending_over_sla} verification${data.pending_over_sla > 1 ? "s" : ""} past the 24h target`, body: "Students are waiting to get in",
    },
    data.repeat_offenders > 0 && {
      icon: Repeat, tone: "bg-lilac text-indigo", href: "/insights",
      title: `${data.repeat_offenders} repeat offender${data.repeat_offenders > 1 ? "s" : ""} flagged`, body: "3+ reports from different people in 30 days",
    },
  ].filter(Boolean) as { icon: typeof Clock; tone: string; href: string; title: string; body: string }[];

  return (
    <>
      <PageHeader title="Overview" subtitle={`${campus ? campus.name : "All campuses"} · last 30 days`} />

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(180px,100%),1fr))] gap-4">
        {kpis.map((k) => (
          <Card key={k.label} className={cn("flex flex-col gap-1.5 p-5", k.tone)}>
            <span className="text-xs font-bold tracking-wide uppercase opacity-80">{k.label}</span>
            <span className="text-3xl font-bold">{k.value}</span>
            <span className="text-sm font-semibold opacity-80">{k.note}</span>
          </Card>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))] gap-4">
        <Card>
          <CardHeader className="flex-row items-baseline justify-between">
            <CardTitle>Signups vs. verified</CardTitle>
            <Legend items={[["#2D2A6E", "Signups"], ["#2EC4A6", "Verified"]]} />
          </CardHeader>
          <CardContent>
            <LineChart series={data.signups_series} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-baseline justify-between">
            <CardTitle>Reports per week</CardTitle>
            <Legend items={[["#C2402D", "High"], ["#FFC94D", "Medium"], ["#C3BFE5", "Low"]]} />
          </CardHeader>
          <CardContent>
            <StackedBars weeks={data.reports_weekly} />
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle>{rc.stuck.title}</CardTitle>
          <p className="text-sm text-muted">{rc.stuck.subtitle}</p>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {reach === "unavailable" ? (
            <p className="text-sm text-muted">{rc.stuck.unavailable}</p>
          ) : !reach ? (
            <p className="text-sm text-muted">Loading…</p>
          ) : reach.stuck_users.length === 0 ? (
            <p className="text-sm font-semibold text-mint-deep">{rc.stuck.empty}</p>
          ) : (
            <>
              <ul className="flex flex-col gap-2">
                {reach.stuck_users.map((u) => (
                  <li key={u.user_id}>
                    <Link href={`/users?q=${u.user_id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-surface p-3 hover:bg-sunk">
                      <span className="flex min-w-40 flex-col">
                        <span className="text-sm font-bold">{u.first_name ?? "No name"}</span>
                        <span className="text-xs text-muted">{[u.course, u.year_level].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="text-sm font-semibold">{rc.stuck.days(u.days_waiting)}</span>
                      <span className="text-sm text-muted">{rc.stuck.shown(u.impressions_7d)}</span>
                      <span className="text-sm text-muted">
                        {rc.stuck.photos(u.photos)} · {rc.stuck.prompts(u.prompts)} · {rc.stuck.stickers(u.stickers)}
                      </span>
                      <span className="ml-auto text-sm font-bold">{rc.stuck.open}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted">{rc.stuck.note}</p>
            </>
          )}
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Needs attention</CardTitle>
          {attention.length > 0 && <Badge variant="high">{attention.length}</Badge>}
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {attention.length === 0 ? (
            <p className="flex items-center gap-2 text-sm font-semibold text-mint-deep">
              <BadgeCheck aria-hidden className="size-5" /> All clear. Nothing urgent right now.
            </p>
          ) : (
            attention.map((a) => (
              <Link key={a.title} href={a.href} className="flex items-center gap-3 rounded-2xl bg-surface p-3 hover:bg-sunk">
                <span className={cn("flex size-10 items-center justify-center rounded-xl", a.tone)}>
                  <a.icon aria-hidden className="size-5" />
                </span>
                <span className="flex flex-col">
                  <span className="text-sm font-bold">{a.title}</span>
                  <span className="text-sm text-muted">{a.body}</span>
                </span>
              </Link>
            ))
          )}
        </CardContent>
      </Card>
    </>
  );
}

function Legend({ items }: { items: [string, string][] }) {
  return (
    <div className="flex gap-3 text-xs font-semibold">
      {items.map(([c, l]) => (
        <span key={l} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: c }} />
          {l}
        </span>
      ))}
    </div>
  );
}

function LineChart({ series }: { series: AdminOverview["signups_series"] }) {
  const max = Math.max(1, ...series.map((d) => Math.max(d.signups, d.verified)));
  const pts = (key: "signups" | "verified") =>
    series.map((d, i) => `${(i / Math.max(1, series.length - 1)) * 300},${100 - (d[key] / max) * 92}`).join(" ");
  const total = series.reduce((s, d) => s + d.signups, 0);
  return (
    <figure>
      <svg viewBox="0 0 300 100" preserveAspectRatio="none" className="h-48 w-full" role="img" aria-label={`${total} signups in the last ${series.length} days`}>
        <polyline points={pts("signups")} fill="none" stroke="#2D2A6E" strokeWidth="2.5" vectorEffect="non-scaling-stroke" className="dark:stroke-[#A9A6D6]" />
        <polyline points={pts("verified")} fill="none" stroke="#2EC4A6" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="mt-2 flex justify-between text-xs text-muted">
        <span>{series[0]?.date}</span>
        <span>{series.at(-1)?.date}</span>
      </figcaption>
    </figure>
  );
}

function StackedBars({ weeks }: { weeks: AdminOverview["reports_weekly"] }) {
  const max = Math.max(1, ...weeks.map((w) => w.high + w.medium + w.low));
  return (
    <div role="img" aria-label="Reports per week by severity" className="flex h-48 items-end gap-3 border-b border-line">
      {weeks.map((w) => {
        const total = w.high + w.medium + w.low;
        return (
          <div key={w.week} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="text-xs font-bold">{total}</span>
            <div className="flex w-full max-w-10 flex-col gap-0.5" style={{ height: `${(total / max) * 85}%` }}>
              {w.high > 0 && <div className="rounded-t-md bg-coral-deep" style={{ flex: w.high }} />}
              {w.medium > 0 && <div className="bg-sunny" style={{ flex: w.medium }} />}
              {w.low > 0 && <div className="bg-[#C3BFE5]" style={{ flex: w.low }} />}
            </div>
            <span className="pb-1 text-[11px] text-muted">{w.week.slice(5)}</span>
          </div>
        );
      })}
    </div>
  );
}
