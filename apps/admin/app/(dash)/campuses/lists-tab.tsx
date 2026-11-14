"use client";

import { useCallback, useEffect, useState } from "react";
import { adminCopy } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Intro, Message, Row } from "../settings/section-ui";

const k = adminCopy.campuses;

type Hall = { id: string; name: string };
type Course = { id: string; name: string; faculty: string | null };

/** The halls of residence for one campus. A rep or an admin adds and removes them; each change is audited. */
export function HallsTab({ campusId }: { campusId: string }) {
  const [items, setItems] = useState<Hall[] | null>(null);
  const [name, setName] = useState("");
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const h = k.halls;

  const load = useCallback(async () => {
    const { data, error: e } = await getSupabase().from("halls").select("id, name").eq("campus_id", campusId).order("name");
    if (e) return setError(adminCopy.settings.loadFailed);
    setItems((data ?? []) as Hall[]);
  }, [campusId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount and when the campus changes
    setItems(null);
    load();
  }, [load]);

  async function add() {
    if (!name.trim()) return;
    setError(null);
    const { error: e } = await getSupabase().from("halls").insert({ campus_id: campusId, name: name.trim() });
    if (e) return setError(e.message);
    setName("");
    setOk(adminCopy.campuses.saved);
    load();
  }
  async function remove(id: string) {
    if (!window.confirm(h.confirmRemove)) return;
    setError(null);
    const { error: e } = await getSupabase().from("halls").delete().eq("id", id);
    if (e) return setError(e.message);
    load();
  }

  if (!items) return error ? <Message error={error} /> : <p className="text-muted">Loading…</p>;
  return (
    <div className="flex flex-col gap-4">
      <Intro>{h.hint}</Intro>
      <Message ok={ok} error={error} />
      {items.length === 0 && <Intro>{h.empty}</Intro>}
      <ul className="flex flex-col gap-2">
        {items.map((x) => (
          <Row key={x.id} className="flex-row items-center justify-between">
            <span className="font-semibold">{x.name}</span>
            <Button variant="destructive" size="sm" onClick={() => remove(x.id)}>
              {h.remove}
            </Button>
          </Row>
        ))}
      </ul>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-hall">{h.add}</Label>
          <Input id="new-hall" maxLength={60} placeholder={h.placeholder} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <Button onClick={add}>{h.add}</Button>
      </div>
    </div>
  );
}

/** The course list students pick from. One at a time, or paste a list (one per line, "Faculty: Course" works too). */
export function CoursesTab({ campusId }: { campusId: string }) {
  const [items, setItems] = useState<Course[] | null>(null);
  const [name, setName] = useState("");
  const [faculty, setFaculty] = useState("");
  const [pasted, setPasted] = useState("");
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const x = k.courses;

  const load = useCallback(async () => {
    const { data, error: e } = await getSupabase().from("courses").select("id, name, faculty").eq("campus_id", campusId).order("faculty").order("name");
    if (e) return setError(adminCopy.settings.loadFailed);
    setItems((data ?? []) as Course[]);
  }, [campusId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount and when the campus changes
    setItems(null);
    load();
  }, [load]);

  async function add() {
    if (!name.trim()) return;
    setError(null);
    const { error: e } = await getSupabase().from("courses").insert({ campus_id: campusId, name: name.trim(), faculty: faculty.trim() || null });
    if (e) return setError(e.message);
    setName("");
    setOk(k.saved);
    load();
  }
  async function addPasted() {
    const rows = pasted
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const i = line.indexOf(":");
        return i > 0 ? { campus_id: campusId, faculty: line.slice(0, i).trim() || null, name: line.slice(i + 1).trim() } : { campus_id: campusId, faculty: null, name: line };
      })
      .filter((r) => r.name);
    if (rows.length === 0) return;
    setError(null);
    const { error: e } = await getSupabase().from("courses").upsert(rows, { onConflict: "campus_id,name", ignoreDuplicates: true });
    if (e) return setError(e.message);
    setPasted("");
    setOk(x.pasted(rows.length));
    load();
  }
  async function remove(id: string) {
    setError(null);
    const { error: e } = await getSupabase().from("courses").delete().eq("id", id);
    if (e) return setError(e.message);
    load();
  }

  if (!items) return error ? <Message error={error} /> : <p className="text-muted">Loading…</p>;
  return (
    <div className="flex flex-col gap-4">
      <Intro>{x.hint}</Intro>
      <Message ok={ok} error={error} />
      {items.length === 0 && <Intro>{x.empty}</Intro>}
      <ul className="flex max-h-96 flex-col gap-2 overflow-auto">
        {items.map((it) => (
          <Row key={it.id} className="flex-row items-center justify-between py-2">
            <span>
              <span className="font-semibold">{it.name}</span>
              {it.faculty && <span className="text-sm text-muted"> · {it.faculty}</span>}
            </span>
            <Button variant="destructive" size="sm" onClick={() => remove(it.id)}>
              {x.remove}
            </Button>
          </Row>
        ))}
      </ul>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-course">{x.add}</Label>
          <Input id="new-course" maxLength={100} placeholder={x.placeholder} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-course-faculty">{x.faculty}</Label>
          <Input id="new-course-faculty" maxLength={100} value={faculty} onChange={(e) => setFaculty(e.target.value)} />
        </div>
        <div>
          <Button onClick={add}>{x.add}</Button>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="paste-courses">{x.paste}</Label>
        <Textarea id="paste-courses" rows={5} value={pasted} onChange={(e) => setPasted(e.target.value)} />
        <p className="text-xs text-muted">{x.pasteHint}</p>
        <div>
          <Button variant="outline" onClick={addPasted}>
            {x.pasteAdd}
          </Button>
        </div>
      </div>
    </div>
  );
}
