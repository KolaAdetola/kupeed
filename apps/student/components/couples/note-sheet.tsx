"use client";

import { useState } from "react";
import { NOTE_MAX_LENGTH, addCoupleNote, copy } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { Button, ErrorNote } from "@/components/ui";
import { coupleError } from "./helpers";

const c = copy.couples.note;

/** Leave a note for each other (up to 280 characters). Both of you can read it; nobody else can. */
export function NoteSheet({ coupleId, meId, onClose, onSaved }: { coupleId: string; meId: string; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await addCoupleNote(getSupabase(), coupleId, meId, text);
      onSaved();
      onClose();
    } catch (e) {
      setError(coupleError(e));
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      title={c.title}
      onClose={onClose}
      footer={
        <>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button variant="trust" disabled={busy || text.trim().length === 0} onClick={save}>
            {busy ? c.sending : c.send}
          </Button>
        </>
      }
    >
      <label htmlFor="couple-note" className="mb-2 block font-display text-xl font-bold text-indigo dark:text-ink">
        {c.label}
      </label>
      <textarea
        id="couple-note"
        rows={5}
        maxLength={NOTE_MAX_LENGTH}
        value={text}
        placeholder={c.placeholder}
        onChange={(e) => setText(e.target.value)}
        className="w-full resize-none rounded-3xl bg-card p-4 text-base ring-2 ring-outline focus:ring-indigo dark:focus:ring-ink"
      />
      <p className="mt-1 text-xs text-muted">{c.left(NOTE_MAX_LENGTH - text.length)}</p>
    </BottomSheet>
  );
}
