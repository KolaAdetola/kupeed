"use client";

import { useEffect, useState } from "react";
import { copy, getMyHidden, hideByEmail, unhide, type HiddenEntry } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote, Spinner } from "@/components/ui";
import { SafetyHeader } from "../safety-ui";

const c = copy.safetyCentre.hidden;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const field = "h-12 w-full rounded-2xl bg-card px-4 ring-2 ring-outline";

export default function HiddenPage() {
  const [items, setItems] = useState<HiddenEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [label, setLabel] = useState("");
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const load = () => getMyHidden(getSupabase()).then(setItems, () => setFailed(true));

  useEffect(() => {
    getMyHidden(getSupabase()).then(setItems, () => setFailed(true));
  }, []);

  async function remove(id: string) {
    setBusy(id);
    setNote(null);
    try {
      await unhide(getSupabase(), id);
      setItems((cur) => cur?.filter((i) => i.id !== id) ?? cur);
    } catch {
      setNote({ ok: false, text: c.failed });
    } finally {
      setBusy(null);
    }
  }

  async function add() {
    setNote(null);
    if (!EMAIL.test(email.trim())) return setNote({ ok: false, text: c.badEmail });
    setAdding(true);
    try {
      await hideByEmail(getSupabase(), email.trim(), label.trim() || undefined);
      setEmail("");
      setLabel("");
      setNote({ ok: true, text: c.added });
      await load();
    } catch {
      setNote({ ok: false, text: c.failed });
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <SafetyHeader title={c.title} back="/safety" />
      <p className="text-muted">{c.intro}</p>

      {failed ? (
        <ErrorNote>{copy.safetyCentre.loadFailed}</ErrorNote>
      ) : !items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <p className="text-muted">{c.empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 rounded-3xl bg-card p-4 shadow-soft">
              <span className="font-bold">{i.label}</span>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => remove(i.id)}
                className="min-h-11 px-2 font-bold text-indigo underline underline-offset-4 disabled:opacity-60 dark:text-ink"
              >
                {busy === i.id ? c.removing : c.remove}
              </button>
            </li>
          ))}
        </ul>
      )}

      <section aria-labelledby="add-hidden" className="flex flex-col gap-3 rounded-3xl bg-sunk p-4">
        <h2 id="add-hidden" className="font-bold">
          {c.addTitle}
        </h2>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          {c.emailLabel}
          <input type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          {c.labelLabel}
          <input type="text" maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} className={field} />
        </label>
        {note && (note.ok ? <p role="status" className="text-sm font-semibold">{note.text}</p> : <ErrorNote>{note.text}</ErrorNote>)}
        <Button variant="trust" disabled={adding || email.trim() === ""} onClick={add}>
          {adding ? c.adding : c.add}
        </Button>
      </section>
    </div>
  );
}
