"use client";

import { useState, type ReactNode } from "react";
import {
  MIN_PHOTOS,
  countedPhotos,
  friendlyError,
  copy,
  saveBasics,
  saveInterests,
  saveIntent,
  savePrivacy,
  savePrompts,
  type MyPhoto,
  type MyProfile,
  type OnboardingCatalog,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { Button, ErrorNote } from "@/components/ui";
// The very same form components onboarding uses.
import { BasicsStep } from "../../onboarding/basics-step";
import { HeadingLevel } from "../../onboarding/fields";
import { IntentStep, PrivacyStep, PromptsStep, StickersStep } from "../../onboarding/other-steps";
import { PhotosStep } from "../../onboarding/photos-step";
import { answeredPrompts, isStepComplete } from "../../onboarding/validate";
import type { SectionKey } from "./profile-sections";

const c = copy.editProfile;

/** Which onboarding step's rules apply to each section, so the Save button matches the server. */
const STEP_FOR: Record<Exclude<SectionKey, "photos">, number> = {
  basics: 1,
  intent: 2,
  stickers: 3,
  prompts: 4,
  privacy: 5,
};

/** A sheet with Save and Cancel. Saving writes straight away; the parent closes the sheet on success. */
function SectionSheet({
  title,
  canSave,
  onSave,
  onClose,
  children,
}: {
  title: string;
  canSave: boolean;
  onSave: () => Promise<void>;
  onClose: () => void;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onSave();
    } catch (e) {
      // The database's own messages (P0001/P0002) are written for students, for example "Pick up to 8 stickers".
      // Anything else (a constraint or permission error) becomes the calm fallback, never raw text.
      setError(friendlyError(e, c.saveFailed));
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      title={title}
      onClose={onClose}
      guard={() => !busy}
      footer={
        <>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button onClick={submit} disabled={busy || !canSave}>
            {busy ? c.saving : c.save}
          </Button>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {c.cancel}
          </Button>
        </>
      }
    >
      <HeadingLevel value="h2">{children}</HeadingLevel>
    </BottomSheet>
  );
}

/** Basics, Looking for, Stickers, Prompts and Privacy: edit a copy, then save the section in one go. */
function DraftSheet({
  section,
  profile,
  catalog,
  onSaved,
  onClose,
}: {
  section: Exclude<SectionKey, "photos">;
  profile: MyProfile;
  catalog: OnboardingCatalog;
  onSaved: (patch: Partial<MyProfile>) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<MyProfile>(profile);
  const patch = (p: Partial<MyProfile>) => setDraft((d) => ({ ...d, ...p }));

  async function save() {
    const sb = getSupabase();
    const d = draft;
    switch (section) {
      case "basics":
        // The birthday and the year level are never sent: neither can be changed once setup is done.
        await saveBasics(sb, d.userId, {
          firstName: d.firstName,
          birthDate: null,
          gender: d.gender!,
          courseId: d.courseId!,
          yearLevel: null, // the year is locked after setup
        });
        onSaved({ firstName: d.firstName.trim(), gender: d.gender, courseId: d.courseId });
        break;
      case "intent":
        await saveIntent(sb, d.userId, d.intent!);
        onSaved({ intent: d.intent });
        break;
      case "stickers":
        {
          // A tag an admin archived drops off here (the picker doesn't show it), as the rules say.
          const available = catalog.interests.map((t) => t.id);
          const kept = d.interestIds.filter((id) => available.includes(id));
          await saveInterests(sb, d.userId, kept, available);
          onSaved({ interestIds: kept });
        }
        break;
      case "prompts": {
        const kept = answeredPrompts(d);
        await savePrompts(sb, d.userId, kept);
        onSaved({ prompts: kept.map((p, i) => ({ ...p, position: i + 1 })) });
        break;
      }
      case "privacy":
        await savePrivacy(sb, d.userId, { hallId: d.hallId, showHall: d.showHall, showYear: d.showYear, showAge: d.showAge });
        onSaved({ hallId: d.hallId, showHall: d.showHall, showYear: d.showYear, showAge: d.showAge });
        break;
    }
  }

  return (
    <SectionSheet title={c.sections[section]} canSave={isStepComplete(STEP_FOR[section], draft, { birthLocked: true })} onSave={save} onClose={onClose}>
      {section === "basics" && <BasicsStep draft={draft} catalog={catalog} birthDateLocked yearLocked genderLocked onChange={patch} />}
      {section === "intent" && <IntentStep draft={draft} catalog={catalog} onChange={patch} />}
      {section === "stickers" && <StickersStep draft={draft} catalog={catalog} onChange={patch} />}
      {section === "prompts" && <PromptsStep draft={draft} catalog={catalog} onChange={patch} />}
      {section === "privacy" && <PrivacyStep draft={draft} catalog={catalog} onChange={patch} />}
    </SectionSheet>
  );
}

/**
 * Photos are files, so each add or remove is saved the moment it happens (as in onboarding).
 * The sheet only has a Done button, and it won't close with fewer photos than a profile needs.
 */
function PhotosSheet({
  profile,
  onPhotos,
  onClose,
}: {
  profile: MyProfile;
  onPhotos: (photos: MyPhoto[]) => void;
  onClose: () => void;
}) {
  const enough = countedPhotos(profile.photos).length >= MIN_PHOTOS;
  return (
    <BottomSheet
      title={c.sections.photos}
      onClose={onClose}
      guard={() => enough}
      footer={
        <Button onClick={onClose} disabled={!enough}>
          {c.done}
        </Button>
      }
    >
      <HeadingLevel value="h2">
        <PhotosStep userId={profile.userId} photos={profile.photos} onChange={onPhotos} />
      </HeadingLevel>
    </BottomSheet>
  );
}

export function EditSheets({
  section,
  profile,
  catalog,
  onSaved,
  onPhotos,
  onClose,
}: {
  section: SectionKey;
  profile: MyProfile;
  catalog: OnboardingCatalog;
  onSaved: (patch: Partial<MyProfile>) => void;
  onPhotos: (photos: MyPhoto[]) => void;
  onClose: () => void;
}) {
  if (section === "photos") return <PhotosSheet profile={profile} onPhotos={onPhotos} onClose={onClose} />;
  // `key` gives each section a fresh copy of the profile to edit.
  return <DraftSheet key={section} section={section} profile={profile} catalog={catalog} onSaved={onSaved} onClose={onClose} />;
}
