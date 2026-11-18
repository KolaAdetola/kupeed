"use client";

import { useEffect, useRef, useState } from "react";
import { Pencil, Plus, X } from "lucide-react";
import { BUCKETS, MAX_PHOTOS, MIN_PHOTOS, PHOTO_FRAMES, RpcError, addPhoto, copy, countedPhotos, removePhoto, replacePhoto, type CroppedUpload, type MyPhoto } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useSignedUrls } from "@/lib/use-signed-urls";
import { ErrorNote, cx } from "@/components/ui";
import { PhotoCropper } from "@/components/photo-crop/photo-cropper";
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
  // The grid shows the whole 4:5 photo, so it loads the full image (the stored thumbnail is the square avatar).
  const urls = useSignedUrls(photos.map((p) => p.path));
  // What the cropper is open on: the files still waiting to be cropped, and the photo being adjusted (if any).
  const [queue, setQueue] = useState<File[]>([]);
  const [adjusting, setAdjusting] = useState<{ photo: MyPhoto; blob: Blob } | null>(null);
  // "Choose another" from inside the cropper swaps the file being cropped; `gen` makes the cropper start fresh on it.
  const swapping = useRef(false);
  const [gen, setGen] = useState(0);

  const sorted = [...photos].sort((a, b) => a.position - b.position);
  // The newest list, for code that finishes after a re-render (a slow upload must not append to an old copy of the list).
  const latest = useRef(sorted);
  useEffect(() => {
    latest.current = [...photos].sort((a, b) => a.position - b.position);
  }, [photos]);
  // One save at a time, checked synchronously: state alone lets a double tap start two uploads of the same photo.
  const inFlight = useRef(false);

  /** Picked files wait in a queue and each one goes through the crop screen before anything is uploaded. */
  function pick(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const picked = Array.from(files);
    if (swapping.current) {
      swapping.current = false;
      setGen((g) => g + 1);
      if (adjusting) setAdjusting({ photo: adjusting.photo, blob: picked[0] });
      else setQueue((q) => [picked[0], ...q.slice(1)]);
    } else {
      setQueue(picked.slice(0, MAX_PHOTOS - sorted.length));
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  async function useCropped(upload: CroppedUpload) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      if (adjusting) {
        const fresh = await replacePhoto(getSupabase(), userId, adjusting.photo, upload);
        latest.current = latest.current.map((p) => (p.id === fresh.id ? fresh : p));
        onChange(latest.current);
        setAdjusting(null);
      } else {
        const photo = await addPhoto(getSupabase(), userId, upload, latest.current.length);
        latest.current = [...latest.current, photo];
        onChange(latest.current);
        setQueue((q) => q.slice(1));
      }
    } catch (e) {
      if (e instanceof RpcError && e.hint === "duplicate_photo") {
        // Nothing was uploaded. Skip this one and carry on with any other photos still waiting.
        setError(c.duplicate);
        if (adjusting) setAdjusting(null);
        else setQueue((q) => q.slice(1));
      } else {
        setError(c.failed);
        setQueue([]);
        setAdjusting(null);
      }
    } finally {
      inFlight.current = false;
      swapping.current = false;
      setBusy(false);
    }
  }

  /** "Adjust": open the cropper on the photo as it is now. Saving uploads a new file and replaces the old one. */
  async function adjust(photo: MyPhoto) {
    setBusy(true);
    setError(null);
    try {
      const { data, error: e } = await getSupabase().storage.from(BUCKETS.photos).download(photo.path);
      if (e || !data) throw e ?? new Error("download");
      setAdjusting({ photo, blob: data });
    } catch {
      setError(copy.photoCrop.adjustFailed);
    } finally {
      setBusy(false);
    }
  }

  const cropping = adjusting ? adjusting.blob : (queue[0] ?? null);
  const croppingPosition = adjusting ? adjusting.photo.position : sorted.length;

  async function remove(photo: MyPhoto) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      latest.current = await removePhoto(getSupabase(), photo, latest.current);
      onChange(latest.current);
    } catch {
      setError(c.failed);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  // Photos the safety team removed stay visible to their owner (marked) so they can delete them, but don't count.
  const counted = countedPhotos(photos).length;
  const needed = Math.max(0, MIN_PHOTOS - counted);

  return (
    <div className="flex flex-col gap-5">
      <StepHeading title={c.title} body={c.body} />
      <p className="-mt-3 text-sm font-semibold text-muted">{c.why}</p>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        aria-label={c.add}
        onChange={(e) => pick(e.target.files)}
      />

      <ul className="grid grid-cols-3 gap-3">
        {sorted.map((p) => {
          const src = urls[p.path];
          return (
            <li key={p.id} style={{ aspectRatio: PHOTO_FRAMES.photo.css }} className="relative overflow-hidden rounded-2xl bg-sunk shadow-soft">
              {src && (
                // Signed URLs change hourly, so plain <img> beats the image optimiser here.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src} alt={`Photo ${p.position + 1}`} className={cx("size-full object-cover", p.removed && "opacity-40 grayscale")} />
              )}
              {p.removed && (
                <span role="img" aria-label={c.removedLabel(p.position + 1)} className="absolute inset-x-1.5 top-1/2 -translate-y-1/2 rounded-full bg-coral-tint px-2 py-0.5 text-center text-xs font-bold text-ink-fixed">
                  {c.removed}
                </span>
              )}
              {p.position === 0 && (
                <span className="font-display absolute bottom-1.5 left-1.5 rounded-full bg-sunny px-2.5 py-0.5 text-xs font-semibold text-ink-fixed">
                  {c.main}
                </span>
              )}
              {!p.removed && (
              <button
                type="button"
                aria-label={copy.photoCrop.adjustLabel(p.position + 1)}
                disabled={busy}
                onClick={() => adjust(p)}
                className="absolute right-1.5 bottom-1.5 flex size-9 items-center justify-center rounded-full bg-indigo-deep/80 text-cream disabled:opacity-50"
              >
                <Pencil aria-hidden className="size-4" />
              </button>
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
              style={{ aspectRatio: PHOTO_FRAMES.photo.css }}
              className={cx(
                "flex w-full flex-col items-center justify-center gap-1 rounded-2xl border-[2.5px] border-dashed border-[#c3bfe5] bg-card text-indigo dark:text-ink",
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
        {needed > 0 ? c.needMore(needed) : c.count(counted, MAX_PHOTOS)}
      </p>
      {error && <ErrorNote>{error}</ErrorNote>}
      <p className="text-sm text-muted">{c.notes}</p>

      {cropping && (
        <PhotoCropper
          key={`${gen}-${adjusting ? adjusting.photo.id : queue.length}`}
          file={cropping}
          kind="photo"
          circle={croppingPosition === 0}
          onUse={useCropped}
          onChooseAnother={() => {
            // Open the picker; the file chosen replaces this one. Closing the picker changes nothing.
            swapping.current = true;
            fileRef.current?.click();
          }}
          onCancel={() => {
            swapping.current = false;
            setAdjusting(null);
            setQueue([]);
          }}
        />
      )}
    </div>
  );
}
