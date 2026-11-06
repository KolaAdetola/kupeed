"use client";

import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { MAX_PHOTOS, MIN_PHOTOS, addPhoto, copy, removePhoto, type MyPhoto } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useSignedUrls } from "@/lib/use-signed-urls";
import { ErrorNote, cx } from "@/components/ui";
import { StepHeading } from "./fields";

const c = copy.onboarding.photos;

/**
 * Photos save the moment they're added or removed (they're files, so there's
 * nothing to "submit" later), then the parent keeps the list in sync.
 */
export function PhotosStep({
  userId,
  photos,
  onChange,
}: {
  userId: string;
  photos: MyPhoto[];
  onChange: (photos: MyPhoto[]) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const urls = useSignedUrls(photos.map((p) => p.thumb ?? p.path));

  const sorted = [...photos].sort((a, b) => a.position - b.position);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    let current = sorted;
    try {
      for (const file of Array.from(files).slice(0, MAX_PHOTOS - current.length)) {
        const photo = await addPhoto(getSupabase(), userId, file, current.length);
        current = [...current, photo];
        onChange(current);
      }
    } catch {
      setError(c.failed);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function remove(photo: MyPhoto) {
    setBusy(true);
    setError(null);
    try {
      onChange(await removePhoto(getSupabase(), photo, sorted));
    } catch {
      setError(c.failed);
    } finally {
      setBusy(false);
    }
  }

  const needed = Math.max(0, MIN_PHOTOS - photos.length);

  return (
    <div className="flex flex-col gap-5">
      <StepHeading title={c.title} body={c.body} />

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        aria-label={c.add}
        onChange={(e) => add(e.target.files)}
      />

      <ul className="grid grid-cols-3 gap-3">
        {sorted.map((p) => {
          const src = urls[p.thumb ?? p.path];
          return (
            <li key={p.id} className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-sunk shadow-soft">
              {src && (
                // Signed URLs change hourly, so plain <img> beats the image optimiser here.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src} alt={`Photo ${p.position + 1}`} className="size-full object-cover" />
              )}
              {p.position === 0 && (
                <span className="font-display absolute bottom-1.5 left-1.5 rounded-full bg-sunny px-2.5 py-0.5 text-xs font-semibold text-ink-fixed">
                  {c.main}
                </span>
              )}
              <button
                type="button"
                aria-label={`${c.remove} ${p.position + 1}`}
                disabled={busy}
                onClick={() => remove(p)}
                className="absolute top-1.5 right-1.5 flex size-9 items-center justify-center rounded-full bg-indigo-deep/80 text-cream disabled:opacity-50"
              >
                <X aria-hidden className="size-4" />
              </button>
            </li>
          );
        })}
        {photos.length < MAX_PHOTOS && (
          <li>
            <button
              type="button"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className={cx(
                "flex aspect-[3/4] w-full flex-col items-center justify-center gap-1 rounded-2xl border-[2.5px] border-dashed border-[#c3bfe5] bg-card text-indigo dark:text-ink",
                busy && "opacity-60",
              )}
            >
              <Plus aria-hidden className="size-7" />
              <span className="text-xs font-bold">{busy ? c.adding : c.add}</span>
            </button>
          </li>
        )}
      </ul>

      <p className="text-sm text-muted" aria-live="polite">
        {needed > 0 ? c.needMore(needed) : c.count(photos.length, MAX_PHOTOS)}
      </p>
      {error && <ErrorNote>{error}</ErrorNote>}
      <p className="text-sm text-muted">{c.notes}</p>
    </div>
  );
}
