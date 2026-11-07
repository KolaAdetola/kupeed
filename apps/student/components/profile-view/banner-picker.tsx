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
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { Button, ErrorNote, cx } from "@/components/ui";
import { ThemeBanner, bannerThemeLabel } from "./banner";

const c = copy.profileView.banner;

type Choice = { kind: "theme"; theme: BannerTheme } | { kind: "photo"; file: File; preview: string };

/**
 * Pick a Kupeed theme or use your own photo. Nothing changes until "Use this banner", and a photo is
 * only uploaded then. Replacing a photo banner deletes the old file.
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
    theme: current?.kind === "theme" ? (current.value as BannerTheme) : "campus",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Free the temporary preview when it's replaced or the sheet closes.
  useEffect(() => {
    return () => {
      if (choice.kind === "photo") URL.revokeObjectURL(choice.preview);
    };
  }, [choice]);

  const unchanged = choice.kind === "theme" && current?.kind === "theme" && current.value === choice.theme;

  async function save() {
    setBusy(true);
    setError(null);
    const sb = getSupabase();
    let uploaded: string | null = null;
    try {
      let next: BannerValue;
      if (choice.kind === "photo") {
        uploaded = await uploadBannerPhoto(sb, userId, choice.file);
        next = { kind: "photo", value: uploaded };
      } else {
        next = { kind: "theme", value: choice.theme };
      }
      await saveBanner(sb, userId, next);
      // Only now that the new banner is saved, remove the old photo (if it was one).
      if (current?.kind === "photo" && current.value !== next.value) await deleteBannerPhoto(sb, current.value).catch(() => {});
      onSaved(next);
    } catch {
      if (uploaded) await deleteBannerPhoto(sb, uploaded).catch(() => {}); // don't leave an orphan behind
      setError(c.failed);
      setBusy(false);
    }
  }

  const tile = "relative aspect-[4/3] overflow-hidden rounded-2xl ring-2";

  return (
    <BottomSheet
      title={c.title}
      onClose={onClose}
      guard={() => !busy}
      footer={
        <Button onClick={save} disabled={busy || unchanged}>
          {busy ? c.saving : c.save}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={c.title}>
          {BANNER_THEMES.map((t) => {
            const selected = choice.kind === "theme" && choice.theme === t;
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setChoice({ kind: "theme", theme: t })}
                className="flex flex-col gap-1.5 text-left"
              >
                <span className={cx(tile, selected ? "ring-mint" : "ring-outline")}>
                  <ThemeBanner theme={t} className="absolute inset-0" />
                  {selected && (
                    <span className="absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-mint text-ink-fixed">
                      <Check aria-hidden className="size-4" strokeWidth={3} />
                    </span>
                  )}
                </span>
                <span className="text-sm font-bold">{bannerThemeLabel(t)}</span>
              </button>
            );
          })}
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label={c.upload}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // so picking the same file again still fires
            if (file) setChoice({ kind: "photo", file, preview: URL.createObjectURL(file) });
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          aria-pressed={choice.kind === "photo"}
          className={cx("flex items-center gap-3 overflow-hidden rounded-2xl bg-card p-3 text-left ring-2", choice.kind === "photo" ? "ring-mint" : "ring-outline")}
        >
          {choice.kind === "photo" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={choice.preview} alt="" className="h-14 w-20 shrink-0 rounded-xl object-cover" />
          ) : (
            <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-lilac text-indigo">
              <Camera aria-hidden className="size-6" />
            </span>
          )}
          <span className="font-bold">{choice.kind === "photo" ? c.change : c.upload}</span>
        </button>

        <p className="text-sm text-muted">{c.note}</p>
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
    </BottomSheet>
  );
}
