"use client";

import { useEffect, useState } from "react";
import { adminCopy, adminWaitlistList, WAITLIST_PAGE_SIZE, type WaitlistFilters, type WaitlistPerson, type WaitlistStats } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Message } from "../settings/section-ui";

const c = adminCopy.waitlist.people;
const YEARS = ["100L", "200L", "300L", "400L", "500L", "PG"];

/** Who is on the waitlist: filter by status, school and year, search by email, 50 at a time. Admins only; opening it is audited. */
export function PeoplePanel({ stats }: { stats: WaitlistStats }) {
  const [status, setStatus] = useState("");
  const [campusId, setCampusId] = useState("");
  const [year, setYear] = useState("");
  const [search, setSearch] = useState("");
  const [typed, setTyped] = useState("");
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; rows: WaitlistPerson[] } | null>(null);
  const [failed, setFailed] = useState(false);

  // The search box waits for a pause in typing, and any change goes back to the first page.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(typed);
      setOffset(0);
    }, 350);
    return () => clearTimeout(t);
  }, [typed]);

  useEffect(() => {
    let alive = true;
    const filters: WaitlistFilters = {
      ...(status ? { status: status as WaitlistFilters["status"] } : {}),
      ...(campusId ? { campusId } : {}),
      ...(year ? { year } : {}),
      ...(search ? { search } : {}),
    };
    adminWaitlistList(getSupabase(), filters, offset).then(
      (d) => {
        if (!alive) return;
        setFailed(false);
        setData(d);
      },
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [status, campusId, year, search, offset]);

  const change = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value);
    setOffset(0);
  };
  const total = data?.total ?? 0;
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + WAITLIST_PAGE_SIZE, total);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{c.title}</CardTitle>
        <p className="text-sm text-muted">{c.body}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-4">
            <Label htmlFor="wp-search">{c.search}</Label>
            <Input id="wp-search" type="search" maxLength={100} value={typed} onChange={(e) => setTyped(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wp-status">{c.status}</Label>
            <Select id="wp-status" value={status} onChange={change(setStatus)}>
              <option value="">{c.allStatus}</option>
              <option value="confirmed">{c.statusLabel.confirmed}</option>
              <option value="pending">{c.statusLabel.pending}</option>
              <option value="unsubscribed">{c.statusLabel.unsubscribed}</option>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wp-school">{c.school}</Label>
            <Select id="wp-school" value={campusId} onChange={change(setCampusId)}>
              <option value="">{c.allSchools}</option>
              {(stats.by_school ?? []).map((s) => (
                <option key={s.campus_id} value={s.campus_id}>
                  {s.school}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wp-year">{c.year}</Label>
            <Select id="wp-year" value={year} onChange={change(setYear)}>
              <option value="">{c.allYears}</option>
              {YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {failed && <Message error={c.failed} />}
        {data && (
          <>
            <p className="text-sm font-semibold" aria-live="polite">
              {c.matched(total)}
            </p>
            {data.rows.length === 0 ? (
              <p className="text-sm text-muted">{c.empty}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead>
                    <tr className="text-xs font-bold tracking-wide text-muted uppercase">
                      <th className="py-2 pr-3">{c.cols.email}</th>
                      <th className="py-2 pr-3">{c.cols.school}</th>
                      <th className="py-2 pr-3">{c.cols.year}</th>
                      <th className="py-2 pr-3">{c.cols.status}</th>
                      <th className="py-2">{c.cols.joined}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((p) => (
                      <tr key={p.id} className="border-t border-line">
                        <td className="py-2 pr-3 font-semibold break-all">{p.email}</td>
                        <td className="py-2 pr-3 capitalize">{p.school ?? "—"}</td>
                        <td className="py-2 pr-3">{p.year_level}</td>
                        <td className="py-2 pr-3">{c.statusLabel[p.status]}</td>
                        <td className="py-2 whitespace-nowrap text-muted">
                          {new Date(p.created_at).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {total > WAITLIST_PAGE_SIZE && (
              <div className="flex flex-wrap items-center gap-3">
                <Button size="sm" variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - WAITLIST_PAGE_SIZE))}>
                  {c.prev}
                </Button>
                <span className="text-sm text-muted">{c.shown(from, to, total)}</span>
                <Button size="sm" variant="outline" disabled={to >= total} onClick={() => setOffset(offset + WAITLIST_PAGE_SIZE)}>
                  {c.next}
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
