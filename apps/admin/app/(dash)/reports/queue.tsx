"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { adminCopy, type Severity } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { PageHeader } from "@/components/page-header";
import { useStaff } from "@/components/staff-gate";
import { useCampus } from "@/components/campus-context";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { hoursSince, loadReports, type ReportRow, type ReportTab } from "./data";
import { ReportDetailPanel, SEVERITY_VARIANT } from "./report-detail";

const c = adminCopy.reports;

export function ReportsQueue() {
  const staff = useStaff();
  const { campusId, loading: campusLoading } = useCampus();
  const [tab, setTab] = useState<ReportTab>("open");
  const [items, setItems] = useState<ReportRow[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [severity, setSeverity] = useState<"all" | Severity>("all");
  const [assignee, setAssignee] = useState<"all" | "mine" | "unassigned">("all");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (which: ReportTab) => {
    try {
      const rows = await loadReports(getSupabase(), which, campusId);
      setError(null);
      setItems(rows);
      setSelectedId((cur) => (cur && rows.some((r) => r.id === cur) ? cur : null));
    } catch {
      setError(c.loadFailed);
      setItems((cur) => cur ?? []);
    }
  }, [campusId]);

  useEffect(() => {
    if (campusLoading) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch when the tab or campus changes
    load(tab);
  }, [tab, load, campusLoading]);

  const visible = useMemo(
    () =>
      (items ?? []).filter(
        (r) =>
          (severity === "all" || r.severity === severity) &&
          (assignee === "all" || (assignee === "mine" ? r.assigned_to === staff.user_id : r.assigned_to === null)),
      ),
    [items, severity, assignee, staff.user_id],
  );
  const selected = visible.find((r) => r.id === selectedId) ?? null;
  const filtered = severity !== "all" || assignee !== "all";

  function switchTab(next: ReportTab) {
    if (next === tab) return;
    setItems(null);
    setSelectedId(null);
    setNotice(null);
    setTab(next);
  }

  return (
    <>
      <PageHeader title={c.title} subtitle={c.subtitle} />

      <div role="tablist" aria-label={c.title} className="mb-4 flex flex-wrap items-center gap-2">
        {(["open", "closed"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => switchTab(t)}
            className={cn(
              "h-10 rounded-full px-5 text-sm font-bold",
              tab === t ? "bg-primary text-primary-foreground" : "bg-card text-ink ring-1 ring-line",
            )}
          >
            {c.tabs[t]}
            {tab === t && items ? ` · ${items.length}` : ""}
          </button>
        ))}
        <div className="ml-auto flex flex-wrap gap-2">
          <Select aria-label={c.filters.severity} className="w-auto" value={severity} onChange={(e) => setSeverity(e.target.value as typeof severity)}>
            <option value="all">{c.filters.severity}: {c.filters.all}</option>
            {(["high", "medium", "low"] as const).map((s) => (
              <option key={s} value={s}>
                {c.severity[s]}
              </option>
            ))}
          </Select>
          <Select aria-label={c.filters.assignee} className="w-auto" value={assignee} onChange={(e) => setAssignee(e.target.value as typeof assignee)}>
            <option value="all">{c.filters.assignee}: {c.filters.all}</option>
            <option value="mine">{c.filters.mine}</option>
            <option value="unassigned">{c.filters.unassigned}</option>
          </Select>
        </div>
      </div>

      {notice && (
        <p role="status" className="mb-4 flex items-center gap-2 rounded-md bg-mint-tint p-3 text-sm font-semibold text-ink-fixed">
          <Check aria-hidden className="size-4" /> {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mb-4 rounded-md bg-coral-tint p-3 text-sm font-semibold text-ink-fixed">
          {error}
        </p>
      )}

      {!items ? (
        <p className="text-muted">Loading…</p>
      ) : visible.length === 0 ? (
        <Card>
          <CardContent className="font-semibold text-muted">
            {filtered ? c.empty.filtered : c.empty[tab]}
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-wrap items-start gap-5">
          <Card className="min-w-0 flex-[1_1_300px] p-2">
            <ul aria-label={c.tabs[tab]}>
              {visible.map((r) => {
                const waiting = hoursSince(r.created_at);
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(r.id);
                        setNotice(null);
                      }}
                      aria-current={r.id === selectedId}
                      className={cn(
                        "flex min-h-16 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left",
                        r.id === selectedId ? "bg-coral-tint text-ink-fixed" : "hover:bg-surface",
                      )}
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-bold">
                          #R-{r.ref} · {r.category?.label ?? "—"}
                        </span>
                        <span className="truncate text-xs opacity-75">
                          {r.reported?.first_name ?? c.deletedUser} · {r.assignee?.display_name ?? c.filters.unassigned}
                          {tab === "open" && ` · ${c.waiting(waiting)}`}
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <Badge variant={SEVERITY_VARIANT[r.severity]}>{c.severity[r.severity]}</Badge>
                        {r.category?.page_on_call && tab === "open" && <Badge variant="outline">{c.urgent}</Badge>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>
          {selected ? (
            <ReportDetailPanel
              key={selected.id}
              report={selected}
              onChanged={(message) => {
                setNotice(message ?? null);
                load(tab);
              }}
            />
          ) : (
            <Card className="min-w-0 flex-[2_1_520px]">
              <CardContent className="text-muted">Choose a report from the list to see the evidence.</CardContent>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
