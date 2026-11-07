"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Eye } from "lucide-react";
import {
  copy,
  loadMyProfile,
  loadOnboardingCatalog,
  type MyPhoto,
  type MyProfile,
  type OnboardingCatalog,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useToast } from "@/components/toast";
import { Button, ErrorNote, Spinner } from "@/components/ui";
import { PreviewSheet } from "./preview-sheet";
import { ProfileSections, type SectionKey } from "./profile-sections";
import { EditSheets } from "./section-sheets";

const c = copy.editProfile;

const SECTIONS: SectionKey[] = ["photos", "basics", "intent", "stickers", "prompts", "privacy"];

type Loaded = { profile: MyProfile; catalog: OnboardingCatalog };

/**
 * The profile as sections, each editable on its own in a bottom sheet. Separate from
 * onboarding: this is for people who've finished setup, and it's one tap and one save,
 * not a multi-step flow.
 */
export function EditProfile() {
  const router = useRouter();
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  // ?section=privacy (from the Me tab) opens that section's sheet as soon as the profile has loaded.
  const wanted = useSearchParams().get("section");
  const [open, setOpen] = useState<SectionKey | "preview" | null>(
    SECTIONS.includes(wanted as SectionKey) ? (wanted as SectionKey) : null,
  );
  const { show, region } = useToast();

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const sb = getSupabase();
      const profile = await loadMyProfile(sb);
      // Setup isn't finished yet: that's what onboarding is for.
      if (!profile.completed) {
        router.replace("/onboarding");
        return;
      }
      setData({ profile, catalog: await loadOnboardingCatalog(sb, profile.campusId) });
    } catch {
      setFailed(true);
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load]);

  const update = (patch: Partial<MyProfile>) => setData((d) => (d ? { ...d, profile: { ...d.profile, ...patch } } : d));

  const saved = (patch: Partial<MyProfile>) => {
    update(patch);
    setOpen(null);
    show(c.saved);
  };

  // Photos save the moment they change, so the card behind the sheet updates as you go.
  const photosChanged = (photos: MyPhoto[]) => {
    update({ photos });
    show(c.saved);
  };

  if (failed) {
    return (
      <div className="flex flex-col gap-4 pt-6">
        <ErrorNote>{c.loadFailed}</ErrorNote>
        <Button onClick={load}>{c.retry}</Button>
      </div>
    );
  }
  if (!data) return <Spinner />;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <Link
          href="/me"
          aria-label={c.back}
          className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-card text-indigo shadow-soft dark:text-ink"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <h1 className="font-display text-3xl font-bold text-indigo dark:text-ink">{c.title}</h1>
      </div>

      <p className="text-muted">{c.intro}</p>

      <Button variant="secondary" onClick={() => setOpen("preview")}>
        <Eye aria-hidden className="size-5" />
        {c.preview}
      </Button>

      <ProfileSections profile={data.profile} catalog={data.catalog} onEdit={setOpen} />

      {open === "preview" && <PreviewSheet userId={data.profile.userId} onClose={() => setOpen(null)} />}
      {open && open !== "preview" && (
        <EditSheets
          section={open}
          profile={data.profile}
          catalog={data.catalog}
          onSaved={saved}
          onPhotos={photosChanged}
          onClose={() => setOpen(null)}
        />
      )}

      {region}
    </div>
  );
}
