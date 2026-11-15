"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useCampus } from "@/components/campus-context";
import { adminCopy, adminSearchUsers, type AdminUserRow, type UserFilter } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatDay } from "./data";
import { UserDetailPanel, VERIFICATION_VARIANT } from "./user-detail";

const c = adminCopy.users;
const PAGE = 50;
const FILTERS = Object.keys(c.filters) as UserFilter[];

export function UsersView() {
  const fromUrl = useSearchParams().get("q") ?? ""; // e.g. a link from the Overview's stuck-users list
  const [query, setQuery] = useState(fromUrl);
  const [search, setSearch] = useState(fromUrl); // the query we actually run, after a short pause in typing
  const [filter, setFilter] = useState<UserFilter>("all");
  const { campusId, loading: campusLoading } = useCampus();
  const [rows, setRows] = useState<AdminUserRow[] | null>(null);
  const [more, setMore] = useState(false);
  // An exact user ID in the link opens that person straight away.
  const [selectedId, setSelectedId] = useState<string | null>(/^[0-9a-f-]{36}$/i.test(fromUrl) ? fromUrl : null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0); // ignore answers to searches we've already moved past

  useEffect(() => {
    const t = setTimeout(() => setSearch(query), 300);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(
    async (offset: number) => {
      const id = ++latest.current;
      try {
        const page = await adminSearchUsers(getSupabase(), { query: search, filter, limit: PAGE, offset, campusId });
        if (id !== latest.current) return;
        setError(null);
        setRows((cur) => (offset === 0 ? page : [...(cur ?? []), ...page]));
        setMore(page.length === PAGE);
      } catch {
        if (id !== latest.current) return;
        setError(c.loadFailed);
        setRows((cur) => cur ?? []);
      }
    },
    [search, filter, campusId],
  );

  useEffect(() => {
    if (campusLoading) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch when the search, filter or campus changes
    load(0);
  }, [load, campusLoading]);

  const selected = rows?.find((r) => r.user_id === selectedId) ?? null;

  // After an action, re-read the list from the top so badges and report counts are fresh.
  const refresh = () => load(0);

  return (
    <>
      <PageHeader title={c.title} subtitle={c.subtitle} />

      <div className="mb-4 flex flex-col gap-3">
        <div className="flex max-w-xl flex-col gap-1.5">
          <Label htmlFor="user-search">{c.searchLabel}</Label>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <Input
              id="user-search"
              type="search"
              className="pl-9"
              placeholder={c.searchPlaceholder}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setRows(null);
              }}
            />
          </div>
        </div>
        <div role="group" aria-label="Filter" className="flex flex-wrap gap-2">
          {FILTERS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={filter === k}
              onClick={() => {
                setFilter(k);
                setRows(null);
                setSelectedId(null);
              }}
              className={cn(
                "h-10 rounded-full px-4 text-sm font-bold",
                filter === k ? "bg-primary text-primary-foreground" : "bg-card text-ink ring-1 ring-line",
              )}
            >
              {c.filters[k]}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p role="alert" className="mb-4 rounded-md bg-coral-tint p-3 text-sm font-semibold text-ink-fixed">
          {error}
        </p>
      )}

      {!rows ? (
        <p className="text-muted">{c.loading}</p>
      ) : rows.length === 0 ? (
        <Card>
          <CardContent className="font-semibold text-muted">{c.empty}</CardContent>
        </Card>
      ) : (
        <div className="flex flex-wrap items-start gap-5">
          <Card className="min-w-0 flex-[1_1_300px] p-2">
            <ul aria-label={c.title}>
              {rows.map((r) => (
                <li key={r.user_id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(r.user_id)}
                    aria-current={r.user_id === selectedId}
                    className={cn(
                      "flex min-h-16 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left",
                      r.user_id === selectedId ? "bg-coral-tint text-ink-fixed" : "hover:bg-surface",
                    )}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-bold">
                        {r.first_name ?? c.noName}
                        {r.handle && <span className="ml-1.5 font-semibold opacity-75">@{r.handle}</span>}
                      </span>
                      <span className="truncate text-xs opacity-75">{r.school_email ?? r.email ?? "—"}</span>
                      <span className="truncate text-xs opacity-75">
                        {[r.course, r.year_level].filter(Boolean).join(" · ") || c.joined(formatDay(r.joined_at))}
                      </span>
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <Badge variant={VERIFICATION_VARIANT[r.verification_status]}>{c.verification[r.verification_status]}</Badge>
                      {r.account_status !== "active" && (
                        <Badge variant={r.account_status === "banned" ? "banned" : "suspended"}>{c.account[r.account_status]}</Badge>
                      )}
                      {r.reports > 0 && <Badge variant="high">{c.reportsCount(r.reports)}</Badge>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {more && (
              <div className="p-2">
                <Button variant="outline" className="w-full" onClick={() => load(rows.length)}>
                  {c.loadMore}
                </Button>
              </div>
            )}
          </Card>

          {selected ? (
            <UserDetailPanel key={selected.user_id} row={selected} onChanged={refresh} />
          ) : (
            <Card className="min-w-0 flex-[2_1_520px]">
              <CardContent className="text-muted">{c.choose}</CardContent>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
