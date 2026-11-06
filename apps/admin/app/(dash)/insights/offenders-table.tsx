"use client";

import { BadgeCheck } from "lucide-react";
import { adminCopy, type AdminSafetyInsights } from "@campus/shared";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const c = adminCopy.insights.offenders;

const dateOf = (iso: string) => new Date(iso).toLocaleDateString("en-NG", { dateStyle: "medium" });

/** Seven columns of words and numbers: a table is the right form, not a chart. */
export function OffendersTable({ rows, dimmed }: { rows: AdminSafetyInsights["repeat_offenders"]; dimmed?: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{c.title}</CardTitle>
        <p className="text-sm text-muted">{c.subtitle}</p>
      </CardHeader>
      <CardContent className={cn("transition-opacity", dimmed && "opacity-60")}>
        {rows.length === 0 ? (
          <p className="flex items-center gap-2 text-sm font-semibold text-mint-deep">
            <BadgeCheck aria-hidden className="size-5" /> {c.empty}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="text-xs tracking-wide text-muted uppercase">
                    <th className="py-2 pr-3 font-bold">{c.name}</th>
                    <th className="px-3 py-2 text-right font-bold">{c.reports}</th>
                    <th className="px-3 py-2 font-bold">{c.reason}</th>
                    <th className="px-3 py-2 font-bold">{c.status}</th>
                    <th className="py-2 pl-3 font-bold">{c.lastAction}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.user_id} className="border-t border-line align-top">
                      <th scope="row" className="py-3 pr-3">
                        <span className="block font-bold">{r.first_name ?? c.noName}</span>
                        <span className="block text-xs font-normal text-muted">
                          {[r.course, r.year_level].filter(Boolean).join(" · ")}
                        </span>
                      </th>
                      <td className="px-3 py-3 text-right font-bold tabular-nums">{r.reports_30d}</td>
                      <td className="px-3 py-3">{r.top_reason ?? "—"}</td>
                      <td className="px-3 py-3">
                        <Badge variant={r.account_status === "active" ? "verified" : r.account_status === "banned" ? "banned" : "suspended"}>
                          {c.account[r.account_status]}
                        </Badge>
                      </td>
                      <td className="py-3 pl-3">
                        {r.last_action ? (
                          <>
                            <span className="block font-semibold capitalize">{r.last_action.action.replaceAll("_", " ")}</span>
                            <span className="block text-xs text-muted">{dateOf(r.last_action.at)}</span>
                          </>
                        ) : (
                          <span className="text-muted">{c.noAction}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-muted">{c.findHint}</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
