"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Check } from "lucide-react";
import {
  BANNER_THEMES,
  copy,
  deleteBannerPhoto,
  saveBanner,
  uploadBannerPhoto,
  type Banner as BannerValue,
  type BannerTheme,
  type CroppedUpload,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { Button, ErrorNote, cx } from "@/components/ui";
import { PhotoCropper } from "@/components/photo-crop/photo-cropper";
import { ThemeBanner, bannerThemeLabel, isTheme } from "./banner";

const c = copy.profileView.banner;

type Choice =
  | { kind: "theme"; theme: BannerTheme }
  | { kind: "photo"; upload: CroppedUpload; preview: string };

/**
 * Pick a Kupeed theme or use your own photo. Nothing changes until "Save banner", and a photo is only
 * uploaded then. Replacing a photo banner deletes the old file once the new one is saved.
 */
export function BannerPicker({
  userId,
  current,
  onSaved,
  onClose,
}: {
  userId: string;
  current: BannerValue | null | undefined;
  onSaved: (banner: BannerValue) => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<Choice>({
    kind: "theme",
    theme:
      current?.kind === "theme" && isTheme(current.value)
        ? current.value
        : "campus_doodles",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // The file waiting in the crop screen. Only the cropped result is kept and uploaded.
  const [cropping, setCropping] = useState<File | null>(null);

  // Free the temporary preview when it's replaced or the sheet closes.
  useEffect(() => {
    return () => {
      if (choice.kind === "photo") URL.revokeObjectURL(choice.preview);
    };
  }, [choice]);

  const unchanged =
    choice.kind === "theme" &&
    current?.kind === "theme" &&
    current.value === choice.theme;

  async function save() {
    setBusy(true);
    setError(null);
    const sb = getSupabase();
    let uploaded: string | null = null;
    try {
      let next: BannerValue;
      if (choice.kind === "photo") {
        uploaded = await uploadBannerPhoto(sb, userId, choice.upload);
        next = { kind: "photo", value: uploaded };
      } else {
        next = { kind: "theme", value: choice.theme };
      }
      await saveBanner(sb, userId, next);
      // Only now that the new banner is saved, remove the old photo (if it was one).
      if (current?.kind === "photo" && current.value !== next.value)
        await deleteBannerPhoto(sb, current.value).catch(() => {});
      onSaved(next);
    } catch {
      if (uploaded) await deleteBannerPhoto(sb, uploaded).catch(() => {}); // don't leave an orphan behind
      setError(c.failed);
      setBusy(false);
    }
  }

  const fileInput = (
    <input
      ref={fileRef}
      type="file"
      accept="image/*"
      className="sr-only"
      aria-label={c.upload}
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = ""; // so picking the same file again still fires
        if (file) setCropping(file);
      }}
    />
  );

  // The crop screen replaces the sheet while it's open. Closing it leaves the previous choice as it was.
  if (cropping) {
    return (
      <>
        {fileInput}
        <PhotoCropper
          file={cropping}
          kind="banner"
          onUse={(upload) => {
            setChoice({
              kind: "photo",
              upload,
              preview: URL.createObjectURL(upload.full.blob),
            });
            setCropping(null);
          }}
          onChooseAnother={() => {
            setCropping(null);
            fileRef.current?.click();
          }}
          onCancel={() => setCropping(null)}
        />
      </>
    );
  }

  return (
    <BottomSheet
      title={c.themesLabel}
      onClose={onClose}
      guard={() => !busy}
      footer={
        <Button onClick={save} disabled={busy || unchanged}>
          {busy ? c.saving : c.save}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <h2 className="font-display text-2xl font-bold text-indigo dark:text-ink">
          {c.title}
        </h2>

        <div
          className="grid grid-cols-2 gap-3"
          role="radiogroup"
          aria-label={c.title}
        >
          {BANNER_THEMES.map((t) => {
            const selected = choice.kind === "theme" && choice.theme === t;
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={bannerThemeLabel(t)}
                onClick={() => setChoice({ kind: "theme", theme: t })}
                className={cx(
                  "relative h-[104px] overflow-hidden rounded-[20px] ring-2 active:scale-[0.98]",
                  selected ? "ring-[3px] ring-coral" : "ring-outline",
                )}
              >
                <ThemeBanner theme={t} className="absolute inset-0" />
                <span className="absolute bottom-2 left-2 rounded-full bg-cream px-2.5 py-1 text-[11px] font-bold text-ink-fixed">
                  {bannerThemeLabel(t)}
                </span>
                {selected && (
                  <span className="absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-cream text-coral-deep">
                    <Check aria-hidden className="size-4" strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {fileInput}
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          aria-pressed={choice.kind === "photo"}
          className={cx(
            "flex min-h-14 items-center gap-3 rounded-[20px] border-2 border-dashed p-3 text-left",
            choice.kind === "photo" ? "border-coral bg-card" : "border-outline",
          )}
        >
          {choice.kind === "photo" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={choice.preview}
              alt=""
              className="h-11 w-14 shrink-0 rounded-xl object-cover"
            />
          ) : (
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-lilac text-indigo">
              <Camera aria-hidden className="size-5" />
            </span>
          )}
          <span className="flex flex-col">
            <span className="font-bold">
              {choice.kind === "photo" ? c.change : c.upload}
            </span>
            <span className="text-xs text-muted">{c.uploadHint}</span>
          </span>
        </button>

        <p className="text-sm text-muted">{c.note}</p>
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
    </BottomSheet>
  );
}
