"use client";

import { useCallback, useEffect, useState } from "react";
import { adminCopy, createInviteCodes, listInviteCodes, revokeInviteCode, type AdminCampus, type InviteCodeRow } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Intro, Message } from "../settings/section-ui";

const k = adminCopy.invites;
const when = (iso: string) => new Date(iso).toLocaleDateString("en-NG", { dateStyle: "medium" });

/**
 * Invite codes: a campus representative gives one to a student they know. Single use, 30 days, and only a scrambled copy
 * is stored, so a code is shown ONCE, right after it is made.
 */
export function InvitesTab({ campus }: { campus: AdminCampus }) {
  const [data, setData] = useState<{ quota: number; codes: InviteCodeRow[] } | null>(null);
  const [count, setCount] = useState(1);
  const [label, setLabel] = useState("");
  const [fresh, setFresh] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = campus.status === "prelaunch" || campus.status === "live";

  const load = useCallback(async () => {
    try {
      setData(await listInviteCodes(getSupabase(), campus.id));
    } catch {
      setError(k.failed);
    }
  }, [campus.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount and when the campus changes
    setData(null);
    setFresh([]);
    load();
  }, [load]);

  async function make() {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const { codes } = await createInviteCodes(getSupabase(), campus.id, count, label.trim() || undefined);
      setFresh(codes);
      setLabel("");
      setOk(k.made(codes.length));
      load();
    } catch (e) {
      setError((e as Error).message || k.failed);
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setError(null);
    try {
      await revokeInviteCode(getSupabase(), id);
      setOk(k.revoked);
      load();
    } catch (e) {
      setError((e as Error).message || k.failed);
    }
  }

  async function copyAll() {
    try {
      await navigator.clipboard.writeText(fresh.join("\n"));
      setOk(k.copied);
    } catch {
      /* the codes are on screen; they can be selected by hand */
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <Intro>{k.body}</Intro>
      {!open && <Message error={k.notOpen} />}
      <Message ok={ok} error={error} />

      {open && (
        <section aria-labelledby="make-codes" className="flex flex-col gap-3 rounded-2xl bg-sunk p-4">
          <h3 id="make-codes" className="font-display text-lg font-semibold text-indigo dark:text-ink">
            {k.make}
          </h3>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="inv-count">{k.howMany}</Label>
              <Input id="inv-count" type="number" min={1} max={20} inputMode="numeric" value={count} onChange={(e) => setCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="inv-label">{k.label}</Label>
              <Input id="inv-label" maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} />
              <p className="text-xs text-muted">{k.labelHint}</p>
            </div>
          </div>
          {data && <p className="text-xs text-muted">{k.quota(data.quota)}</p>}
          <div>
            <Button disabled={busy} onClick={make}>
              {busy ? k.working : k.make}
            </Button>
          </div>

          {fresh.length > 0 && (
            <div className="flex flex-col gap-2 rounded-xl bg-card p-4 ring-2 ring-mint">
              <p className="text-sm font-bold">{k.made(fresh.length)}</p>
              <ul className="flex flex-col gap-1 font-mono text-lg tracking-wider">
                {fresh.map((code) => (
                  <li key={code}>{code}</li>
                ))}
              </ul>
              <div>
                <Button variant="outline" size="sm" onClick={copyAll}>
                  {k.copyAll}
                </Button>
              </div>
            </div>
          )}
        </section>
      )}

      {!data ? (
        <p className="text-muted">Loading…</p>
      ) : data.codes.length === 0 ? (
        <Intro>{k.empty}</Intro>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="text-xs text-muted">
                <th className="py-2 pr-3 font-semibold">{k.columns.code}</th>
                <th className="py-2 pr-3 font-semibold">{k.columns.note}</th>
                <th className="py-2 pr-3 font-semibold">{k.columns.status}</th>
                <th className="py-2 pr-3 font-semibold">{k.columns.usedBy}</th>
                <th className="py-2 pr-3 font-semibold">{k.columns.expires}</th>
                <th className="py-2 pr-3 font-semibold">{k.columns.madeBy}</th>
                <th className="py-2 font-semibold" />
              </tr>
            </thead>
            <tbody>
              {data.codes.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="py-2 pr-3 font-mono">{k.codeEnding(r.hint)}</td>
                  <td className="py-2 pr-3">{r.label ?? "—"}</td>
                  <td className="py-2 pr-3">
                    <Badge variant={r.status === "active" ? "verified" : r.status === "used" ? "default" : "pending"}>{k.status[r.status]}</Badge>
                  </td>
                  <td className="py-2 pr-3">{r.used_by_name ? `${r.used_by_name}${r.used_at ? ` · ${when(r.used_at)}` : ""}` : "—"}</td>
                  <td className="py-2 pr-3">{when(r.expires_at)}</td>
                  <td className="py-2 pr-3">{r.created_by_name ?? "—"}</td>
                  <td className="py-2 text-right">
                    {r.status === "active" && (
                      <Button variant="destructive" size="sm" onClick={() => revoke(r.id)}>
                        {k.revoke}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted">{k.privacy}</p>
    </div>
  );
}
