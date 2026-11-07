"use client";

import { useRef, useState } from "react";
import { Camera } from "lucide-react";
import { MEMORY_CAPTION_MAX_LENGTH, addNoteMemory, addPhotoMemory, copy } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { Button, ErrorNote, cx } from "@/components/ui";
import { coupleError, todayInput } from "./helpers";

const c = copy.couples.memories;

/** Add a memory: a photo (compressed in the browser first) with an optional caption, or a few words. */
export function AddMemorySheet({ coupleId, meId, onClose, onSaved }: { coupleId: string; meId: string; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<"photo" | "note">("photo");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [date, setDate] = useState(todayInput);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function choose(f: File | null) {
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(f ? URL.createObjectURL(f) : null);
  }

  const ready = kind === "photo" ? file !== null : caption.trim().length > 0;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const sb = getSupabase();
      if (kind === "photo" && file) await addPhotoMemory(sb, coupleId, meId, file, caption, date);
      else await addNoteMemory(sb, coupleId, meId, caption, date);
      onSaved();
      onClose();
    } catch (e) {
      setError(kind === "photo" && !(e instanceof Error && "code" in e) ? c.photoTooBig : coupleError(e));
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      title={c.addTitle}
      onClose={onClose}
      footer={
        <>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button variant="trust" disabled={busy || !ready} onClick={save}>
            {busy ? c.saving : c.save}
          </Button>
        </>
      }
    >
      <div role="tablist" aria-label={c.addTitle} className="mb-4 flex gap-2">
        {(["photo", "note"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            onClick={() => setKind(k)}
            className={cx("min-h-11 flex-1 rounded-full text-sm font-bold ring-2", kind === k ? "bg-indigo text-cream ring-indigo" : "bg-card text-indigo ring-outline dark:text-ink")}
          >
            {k === "photo" ? c.photo : c.words}
          </button>
        ))}
      </div>

      {kind === "photo" && (
        <div className="mb-4 flex flex-col items-center gap-3">
          <input ref={inputRef} type="file" accept="image/*" className="sr-only" aria-label={c.choosePhoto} onChange={(e) => choose(e.target.files?.[0] ?? null)} />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex min-h-40 w-full items-center justify-center overflow-hidden rounded-3xl bg-sunk text-muted ring-2 ring-outline"
          >
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="" className="max-h-64 w-full object-cover" />
            ) : (
              <span className="flex flex-col items-center gap-2 font-bold">
                <Camera aria-hidden className="size-8" />
                {c.choosePhoto}
              </span>
            )}
          </button>
          {preview && (
            <button type="button" onClick={() => inputRef.current?.click()} className="min-h-11 text-sm font-bold text-indigo underline underline-offset-4 dark:text-ink">
              {c.changePhoto}
            </button>
          )}
        </div>
      )}

      <label htmlFor="memory-caption" className="mb-1 block text-sm font-bold">
        {kind === "photo" ? c.caption : c.captionRequired}
      </label>
      <input
        id="memory-caption"
        maxLength={MEMORY_CAPTION_MAX_LENGTH}
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        className="h-12 w-full rounded-2xl bg-card px-4 ring-2 ring-outline"
      />
      <p className="mt-1 mb-4 text-xs text-muted">{c.left(MEMORY_CAPTION_MAX_LENGTH - caption.length)}</p>

      <label htmlFor="memory-date" className="mb-1 block text-sm font-bold">
        {c.date}
      </label>
      <input
        id="memory-date"
        type="date"
        max={todayInput()}
        value={date}
        onChange={(e) => setDate(e.target.value)}
        className="h-12 w-full rounded-2xl bg-card px-4 ring-2 ring-outline"
      />
    </BottomSheet>
  );
}
