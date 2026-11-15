"use client";

import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import {
  PHOTO_FRAMES,
  copy,
  genderLabels,
  intentLabels,
  showMeLabels,
  yearLabels,
  type MyProfile,
  type OnboardingCatalog,
} from "@campus/shared";
import { useSignedUrls } from "@/lib/use-signed-urls";
import { Sticker } from "@/components/ui";

const c = copy.editProfile;
const s = c.summary;

export type SectionKey = "photos" | "basics" | "intent" | "stickers" | "prompts" | "privacy";
const ORDER: SectionKey[] = ["photos", "basics", "intent", "stickers", "prompts", "privacy"];

function ageOf(birthDate: string): number | null {
  if (!birthDate) return null;
  const born = new Date(`${birthDate}T00:00:00`);
  const now = new Date();
  let age = now.getFullYear() - born.getFullYear();
  if (now < new Date(now.getFullYear(), born.getMonth(), born.getDate())) age--;
  return age;
}

const prettyDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" });

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-muted">{label}</dt>
          <dd className="font-bold wrap-break-word">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function PhotosSummary({ profile }: { profile: MyProfile }) {
  const photos = [...profile.photos].sort((a, b) => a.position - b.position);
  const urls = useSignedUrls(photos.map((p) => p.path));
  if (photos.length === 0) return <p className="text-sm text-muted">{s.noPhotos}</p>;
  return (
    <div className="flex flex-col gap-2">
      <ul className="grid grid-cols-6 gap-2">
        {photos.map((p) => {
          const src = urls[p.path];
          return (
            <li key={p.id} style={{ aspectRatio: PHOTO_FRAMES.photo.css }} className="overflow-hidden rounded-xl bg-sunk">
              {src && (
                // Signed URLs change hourly, so plain <img> beats the image optimiser here.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src} alt={`Photo ${p.position + 1}`} className="size-full object-cover" />
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted">{s.photoCount(photos.length)}</p>
    </div>
  );
}

function summaryFor(key: SectionKey, profile: MyProfile, catalog: OnboardingCatalog): ReactNode {
  switch (key) {
    case "photos":
      return <PhotosSummary profile={profile} />;

    case "basics": {
      const course = catalog.courses.find((x) => x.id === profile.courseId)?.name;
      return (
        <div className="flex flex-col gap-4">
          <Facts
            rows={[
              [s.firstName, profile.firstName || s.notSet],
              [s.age, ageOf(profile.birthDate) ?? s.notSet],
              [s.gender, profile.gender ? genderLabels[profile.gender] : s.notSet],
              [s.showMe, profile.showMe.length ? profile.showMe.map((g) => showMeLabels[g]).join(", ") : s.notSet],
              [s.course, course ?? s.notSet],
              [s.year, profile.yearLevel ? yearLabels[profile.yearLevel] : s.notSet],
            ]}
          />
          {/* Read-only once setup is done: it's what keeps the 18+ rule honest. */}
          <div className="flex items-start gap-3 rounded-2xl bg-sunk p-3 text-sm">
            <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
            <div>
              <p className="text-muted">{s.birthday}</p>
              <p className="font-bold">{profile.birthDate ? prettyDate(profile.birthDate) : s.notSet}</p>
              <p className="text-muted">{copy.onboarding.basics.birthdayLocked}</p>
            </div>
          </div>
        </div>
      );
    }

    case "intent":
      return <p className="font-bold">{profile.intent ? intentLabels[profile.intent] : s.notSet}</p>;

    case "stickers": {
      const picked = catalog.interests.filter((i) => profile.interestIds.includes(i.id));
      if (picked.length === 0) return <p className="text-sm text-muted">{s.noStickers}</p>;
      return (
        <ul className="flex flex-wrap gap-2.5">
          {picked.map((t, i) => (
            <li key={t.id}>
              <Sticker label={t.label} index={i} />
            </li>
          ))}
        </ul>
      );
    }

    case "prompts": {
      const rows = [...profile.prompts].sort((a, b) => a.position - b.position);
      if (rows.length === 0) return <p className="text-sm text-muted">{s.noPrompts}</p>;
      return (
        <dl className="flex flex-col gap-3 text-sm">
          {rows.map((p) => (
            <div key={p.position}>
              <dt className="text-muted">{catalog.questions.find((q) => q.id === p.questionId)?.text ?? ""}</dt>
              <dd className="font-bold">{p.answer}</dd>
            </div>
          ))}
        </dl>
      );
    }

    case "privacy": {
      const hall = catalog.halls.find((h) => h.id === profile.hallId)?.name;
      return (
        <Facts
          rows={[
            [s.hall, hall ?? s.hallNone],
            [s.hallOnProfile, profile.showHall ? s.shown : s.hidden],
            [s.yearOnProfile, profile.showYear ? s.shown : s.hidden],
          ]}
        />
      );
    }
  }
}

/** The whole profile as six cards, each with its own Edit button. */
export function ProfileSections({
  profile,
  catalog,
  onEdit,
}: {
  profile: MyProfile;
  catalog: OnboardingCatalog;
  onEdit: (key: SectionKey) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      {ORDER.map((key) => {
        const title = c.sections[key];
        return (
          <section key={key} aria-labelledby={`section-${key}`} className="flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-soft">
            <div className="flex items-center justify-between gap-3">
              <h2 id={`section-${key}`} className="font-display text-xl font-semibold text-indigo dark:text-ink">
                {title}
              </h2>
              <button
                type="button"
                aria-label={c.editSection(title)}
                onClick={() => onEdit(key)}
                className="h-11 shrink-0 rounded-full bg-sunk px-4 text-sm font-bold text-indigo dark:text-ink"
              >
                {c.edit}
              </button>
            </div>
            {summaryFor(key, profile, catalog)}
          </section>
        );
      })}
    </div>
  );
}
