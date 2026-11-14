"use client";

import { useCallback, useEffect, useState } from "react";
import { adminCopy, adminCreateCampusFromApplication, adminListApplications, adminRejectApplication, type CampusApplication } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCampus } from "@/components/campus-context";
import { Intro, Message, Row } from "../settings/section-ui";

const k = adminCopy.campuses.applications;

/** What ambassadors sent from the website. Admins create the campus (set up, with their halls and courses) or reject. */
export function ApplicationsTab() {
  const { reload } = useCampus();
  const [items, setItems] = useState<CampusApplication[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await adminListApplications(getSupabase()));
    } catch {
      setError(adminCopy.settings.loadFailed);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load]);

  async function approve(id: string) {
    setBusy(id);
    setError(null);
    setOk(null);
    try {
      await adminCreateCampusFromApplication(getSupabase(), id);
      setOk(k.created);
      reload();
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  async function reject(id: string) {
    setBusy(id);
    setError(null);
    setOk(null);
    try {
      await adminRejectApplication(getSupabase(), id);
      setOk(k.rejected);
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (!items) return error ? <Message error={error} /> : <p className="text-muted">Loading…</p>;
  return (
    <div className="flex flex-col gap-4">
      <Intro>{k.hint}</Intro>
      <Message ok={ok} error={error} />
      {items.length === 0 && <Intro>{k.empty}</Intro>}
      <ul className="flex flex-col gap-3">
        {items.map((a) => (
          <Row key={a.id}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">{a.school_name}</span>
              <span className="text-sm text-muted">({a.short_name}{a.city ? `, ${a.city}` : ""})</span>
              <Badge variant={a.status === "new" ? "pending" : a.status === "approved" ? "verified" : "outline"}>{k.statuses[a.status]}</Badge>
              <span className="ml-auto text-xs text-muted">{new Date(a.created_at).toLocaleDateString("en-NG", { dateStyle: "medium" })}</span>
            </div>
            <p className="text-sm">
              <span className="text-muted">{k.contact}: </span>
              {a.contact_name} · {a.contact_email}
              {a.contact_phone ? ` · ${a.contact_phone}` : ""}
            </p>
            <p className="text-sm text-muted">{k.lists(a.halls.length, a.courses.length)}{a.email_domains.length ? ` · ${a.email_domains.join(", ")}` : ""}</p>
            {a.spot_ideas && <p className="text-sm">{a.spot_ideas}</p>}
            {a.notes && <p className="text-sm text-muted">{a.notes}</p>}
            {a.status === "new" && (
              <>
                <div className="flex flex-wrap gap-2">
                  <Button disabled={busy === a.id} onClick={() => approve(a.id)}>
                    {k.approve}
                  </Button>
                  <Button variant="destructive" disabled={busy === a.id} onClick={() => reject(a.id)}>
                    {k.reject}
                  </Button>
                </div>
                <p className="text-xs text-muted">{k.next}</p>
              </>
            )}
          </Row>
        ))}
      </ul>
    </div>
  );
}
