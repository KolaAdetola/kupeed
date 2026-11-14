"use client";

import { useState } from "react";
import { adminCopy, adminCreateCampus } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { useCampus } from "@/components/campus-context";
import { cn } from "@/lib/utils";
import { Message } from "../settings/section-ui";

const c = adminCopy.campuses;

/** Every campus, with its status. Click one to work on it below. Admins can add a new one here. */
export function CampusList() {
  const { campuses, campusId, setCampusId, reload } = useCampus();
  const [name, setName] = useState("");
  const [short, setShort] = useState("");
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    if (name.trim().length < 3) return setError(c.create.nameInvalid);
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const id = await adminCreateCampus(getSupabase(), { name: name.trim(), short_name: short.trim() || undefined, city: city.trim() || null });
      setName("");
      setShort("");
      setCity("");
      setOk(c.create.created);
      reload();
      setCampusId(id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="max-w-4xl">
      <CardContent className="flex flex-col gap-4">
        {campuses.length === 0 && <p className="text-sm text-muted">{c.list.empty}</p>}
        <ul className="grid gap-3 sm:grid-cols-2">
          {campuses.map((x) => (
            <li key={x.id}>
              <button
                type="button"
                onClick={() => setCampusId(x.id)}
                aria-pressed={campusId === x.id}
                className={cn("flex w-full flex-col gap-1 rounded-2xl p-4 text-left ring-2", campusId === x.id ? "bg-card ring-indigo dark:ring-ink" : "bg-sunk ring-transparent")}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-bold">{x.short_name}</span>
                  <Badge variant={x.status === "live" ? "verified" : x.status === "paused" ? "banned" : "pending"}>{c.statuses[x.status]}</Badge>
                </span>
                <span className="text-xs text-muted">{x.name}{x.city ? ` · ${x.city}` : ""}</span>
                <span className="text-xs text-muted">
                  {c.list.students(x.students)} · {c.list.halls(x.halls)} · {c.list.courses(x.courses)}
                </span>
              </button>
            </li>
          ))}
        </ul>

        <section aria-labelledby="add-campus" className="flex flex-col gap-3 rounded-2xl border-2 border-dashed border-line p-4">
          <h3 id="add-campus" className="font-display text-lg font-semibold text-indigo dark:text-ink">
            {c.create.title}
          </h3>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-campus-name">{c.create.name}</Label>
              <Input id="new-campus-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-campus-short">{c.create.short}</Label>
              <Input id="new-campus-short" value={short} maxLength={30} onChange={(e) => setShort(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-campus-city">{c.create.city}</Label>
              <Input id="new-campus-city" value={city} maxLength={60} onChange={(e) => setCity(e.target.value)} />
            </div>
          </div>
          <Message ok={ok} error={error} />
          <div>
            <Button disabled={busy} onClick={create}>
              {c.create.submit}
            </Button>
          </div>
        </section>
      </CardContent>
    </Card>
  );
}
