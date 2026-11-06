"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
  RpcError,
  completeOnboarding,
  copy,
  loadMyProfile,
  loadOnboardingCatalog,
  saveBasics,
  saveInterests,
  saveIntent,
  savePrivacy,
  savePrompts,
  type MyProfile,
  type OnboardingCatalog,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote, Spinner, cx } from "@/components/ui";
import { BasicsStep } from "./basics-step";
import { IntentStep, PrivacyStep, PromptsStep, StickersStep } from "./other-steps";
import { PhotosStep } from "./photos-step";
import { STEP_COUNT, STEP_FOR_MISSING, answeredPrompts, firstIncompleteStep, isStepComplete } from "./validate";

const c = copy.onboarding;

type Loaded = { profile: MyProfile; catalog: OnboardingCatalog };

/** Turns a database error into something a student can act on. */
function friendly(e: unknown): string {
  if (e instanceof RpcError) {
    if (e.hint === "age_gate") return c.basics.underage;
    return e.message;
  }
  return e instanceof Error ? e.message : c.loadFailed;
}

export function OnboardingFlow() {
  const router = useRouter();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [draft, setDraft] = useState<MyProfile | null>(null);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const sb = getSupabase();
      const profile = await loadMyProfile(sb);
      const catalog = await loadOnboardingCatalog(sb, profile.campusId);
      setLoaded({ profile, catalog });
      setDraft(profile);
      // New students resume where they left off. Editing starts at the top.
      setStep(profile.completed ? 0 : firstIncompleteStep(profile));
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load]);

  const goTo = (n: number) => {
    setStep(n);
    setError(null);
    window.scrollTo({ top: 0 });
  };

  if (loadError) {
    return (
      <div className="flex flex-col gap-4 pt-6">
        <ErrorNote>{c.loadFailed}</ErrorNote>
        <Button onClick={load}>{c.retry}</Button>
      </div>
    );
  }
  if (!loaded || !draft) return <Spinner />;

  const { catalog } = loaded;
  const editing = loaded.profile.completed;
  const birthDateLocked = editing && loaded.profile.birthDate !== "";
  const last = step === STEP_COUNT - 1;
  const ready = isStepComplete(step, draft);
  const patch = (p: Partial<MyProfile>) => setDraft((d) => (d ? { ...d, ...p } : d));

  async function saveStep(): Promise<void> {
    const sb = getSupabase();
    const d = draft!;
    switch (step) {
      case 1:
        await saveBasics(sb, d.userId, {
          firstName: d.firstName,
          birthDate: birthDateLocked ? null : d.birthDate,
          gender: d.gender!,
          showMe: d.showMe,
          courseId: d.courseId!,
          yearLevel: d.yearLevel!,
        });
        break;
      case 2:
        await saveIntent(sb, d.userId, d.intent!);
        break;
      case 3:
        await saveInterests(sb, d.userId, d.interestIds);
        break;
      case 4: {
        const kept = answeredPrompts(d);
        await savePrompts(sb, d.userId, kept);
        patch({ prompts: kept });
        break;
      }
      case 5:
        await savePrivacy(sb, d.userId, { hallId: d.hallId, showHall: d.showHall, showYear: d.showYear });
        break;
    }
  }

  async function next() {
    setBusy(true);
    setError(null);
    try {
      await saveStep();
      if (!last) {
        goTo(step + 1);
        return;
      }
      // The server checks everything again and tells us exactly what's missing.
      const res = await completeOnboarding(getSupabase());
      if (res.ok) {
        const destination = editing ? "/me" : res.verification_status === "verified" ? "/today" : "/verify";
        router.replace(destination);
        router.refresh();
        return;
      }
      const target = Math.min(...res.missing.map((k) => STEP_FOR_MISSING[k] ?? 0));
      setStep(Number.isFinite(target) ? target : 0);
      setError(c.stillMissing);
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-4">
        {step > 0 ? (
          <button
            type="button"
            aria-label={c.back}
            onClick={() => goTo(step - 1)}
            className="flex size-12 items-center justify-center rounded-2xl bg-card text-indigo shadow-soft dark:text-ink"
          >
            <ArrowLeft aria-hidden className="size-5" />
          </button>
        ) : (
          <Link
            href="/me"
            aria-label={c.back}
            className="flex size-12 items-center justify-center rounded-2xl bg-card text-indigo shadow-soft dark:text-ink"
          >
            <ArrowLeft aria-hidden className="size-5" />
          </Link>
        )}
        <div className="flex flex-1 flex-col gap-2">
          <span className="text-sm font-bold text-muted">{c.progress(step + 1, STEP_COUNT)}</span>
          <div
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={STEP_COUNT}
            aria-valuenow={step + 1}
            className="flex gap-1.5"
          >
            {Array.from({ length: STEP_COUNT }, (_, i) => (
              <span key={i} className={cx("h-2 flex-1 rounded-full", i <= step ? "bg-coral" : "bg-line")} />
            ))}
          </div>
        </div>
      </div>

      {step === 0 && <PhotosStep userId={draft.userId} photos={draft.photos} onChange={(photos) => patch({ photos })} />}
      {step === 1 && <BasicsStep draft={draft} catalog={catalog} birthDateLocked={birthDateLocked} onChange={patch} />}
      {step === 2 && <IntentStep draft={draft} catalog={catalog} onChange={patch} />}
      {step === 3 && <StickersStep draft={draft} catalog={catalog} onChange={patch} />}
      {step === 4 && <PromptsStep draft={draft} catalog={catalog} onChange={patch} />}
      {step === 5 && <PrivacyStep draft={draft} catalog={catalog} onChange={patch} />}

      <div className="sticky bottom-0 -mx-5 flex flex-col gap-3 bg-surface/95 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button onClick={next} disabled={busy || !ready}>
          {busy ? c.saving : last ? (editing ? c.saveChanges : c.finish) : c.continue}
        </Button>
      </div>
    </div>
  );
}
