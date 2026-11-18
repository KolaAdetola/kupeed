"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
  RpcError,
  DEFAULT_MAX_AGE,
  ageOn,
  completeOnboarding,
  copy,
  getAgeRules,
  getYearStatus,
  markInstallMoment,
  markPushMoment,
  setYearWaitlist,
  type YearLevel,
  loadMyProfile,
  loadOnboardingCatalog,
  saveBasics,
  setMyHandle,
  normalizeHandle,
  saveInterests,
  saveIntent,
  savePrivacy,
  savePrompts,
  type MyProfile,
  type OnboardingCatalog,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { Button, ErrorNote, Spinner, cx } from "@/components/ui";
import { BasicsStep } from "./basics-step";
import { IntentStep, PrivacyStep, PromptsStep, StickersStep } from "./other-steps";
import { PhotosStep } from "./photos-step";
import { HandleStep } from "./handle-step";
import type { HandleState } from "@/components/handle/handle-field";
import { Lock } from "lucide-react";
import { STEP_COUNT, STEP_FOR_MISSING, answeredPrompts, firstIncompleteStep, isStepComplete } from "./validate";

const c = copy.onboarding;

type Loaded = { profile: MyProfile; catalog: OnboardingCatalog };

/** Turns a database error into something a student can act on. */
function friendly(e: unknown): string {
  if (e instanceof RpcError) {
    if (e.hint === "age_gate") return c.basics.underage;
    if (e.hint === "age_max") return c.basics.tooOld;
    if (e.hint === "year_level_closed") return c.basics.yearClosed;
    if (e.hint === "unavailable") return copy.handle.problems.unavailable;
    if (e.hint === "invalid_handle") return copy.handle.rules;
    if (e.hint === "too_soon") return copy.handle.me.tooSoon;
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
  // The oldest age allowed (an admin setting), and the birthday the student has confirmed in this visit.
  const [maxAge, setMaxAge] = useState(DEFAULT_MAX_AGE);
  const [confirmedBirth, setConfirmedBirth] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  // Which year levels are open (null = couldn't be read, so don't disable anything; the database still decides).
  const [allowedYears, setAllowedYears] = useState<YearLevel[] | null>(null);
  const [notified, setNotified] = useState(false);
  // The handle step: whether people may find them by it, and what the live availability check last said.
  const [findable, setFindable] = useState(true);
  const [handleState, setHandleState] = useState<HandleState>("empty");
  const [savedHandle, setSavedHandle] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const sb = getSupabase();
      const profile = await loadMyProfile(sb);
      // No campus yet means no invite code was used: that happens on the verification screen, not here.
      if (!profile.campusId) {
        router.replace("/verify");
        return;
      }
      const catalog = await loadOnboardingCatalog(sb, profile.campusId);
      // If the limits can't be read, the date picker falls back to 18 and 35 and the database still decides.
      const rules = await getAgeRules(sb).catch(() => null);
      if (rules) setMaxAge(rules.max_age);
      const years = await getYearStatus(sb).catch(() => null);
      if (years) {
        setAllowedYears(years.allowed);
        setNotified(years.waitlisted);
      }
      // Setup is finished: editing happens on its own screen, not in this wizard.
      if (profile.completed) {
        router.replace("/me/edit");
        return;
      }
      setLoaded({ profile, catalog });
      setDraft(profile);
      setSavedHandle(profile.handle);
      // Students resume where they left off.
      setStep(firstIncompleteStep(profile, rules?.max_age ?? DEFAULT_MAX_AGE));
    } catch {
      setLoadError(true);
    }
  }, [router]);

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
  const last = step === STEP_COUNT - 1;
  const ready = isStepComplete(step, draft, { maxAge }) && (step !== 6 || handleState === "ok");
  const patch = (p: Partial<MyProfile>) => setDraft((d) => (d ? { ...d, ...p } : d));

  async function saveStep(): Promise<void> {
    const sb = getSupabase();
    const d = draft!;
    switch (step) {
      case 1:
        await saveBasics(sb, d.userId, {
          firstName: d.firstName,
          birthDate: d.birthDate,
          gender: d.gender!,
          courseId: d.courseId!,
          yearLevel: d.yearLevel!,
        });
        break;
      case 2:
        await saveIntent(sb, d.userId, d.intent!);
        break;
      case 3:
        await saveInterests(sb, d.userId, d.interestIds, catalog.interests.map((t) => t.id));
        break;
      case 4: {
        const kept = answeredPrompts(d);
        await savePrompts(sb, d.userId, kept);
        patch({ prompts: kept });
        break;
      }
      case 5:
        await savePrivacy(sb, d.userId, { hallId: d.hallId, showHall: d.showHall, showYear: d.showYear, showAge: d.showAge });
        break;
      case 6: {
        const handle = normalizeHandle(d.handle ?? "");
        await setMyHandle(sb, handle, findable);
        setSavedHandle(handle);
        break;
      }
    }
  }

  /** The Continue button. On the basics step, the student first confirms the age we worked out from their birthday. */
  function onContinue() {
    if (step === 1 && draft!.birthDate && draft!.birthDate !== confirmedBirth) {
      setConfirming(true);
      return;
    }
    next();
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
        markInstallMoment("setup"); // offered once: Add to Home Screen first (on iPhone, notifications need it)
        markPushMoment(); // finishing setup is a good moment to offer notifications (asked softly, a few seconds later)
        // Verified: offer the optional "Your vibe" questions first (one tap skips straight to Today).
        const destination = res.verification_status === "verified" ? "/me/vibe?from=setup" : "/verify";
        router.replace(destination);
        router.refresh();
        return;
      }
      const target = Math.min(...res.missing.map((k) => STEP_FOR_MISSING[k] ?? 0));
      setStep(Number.isFinite(target) ? target : 0);
      setError(res.missing.includes("year_level_closed") ? c.basics.yearClosed : c.stillMissing);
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
              <span key={i} className={cx("h-2 flex-1 rounded-full", i <= step ? "bg-coral" : "bg-outline")} />
            ))}
          </div>
        </div>
      </div>

      {step === 0 && (
        <>
          <PhotosStep userId={draft.userId} photos={draft.photos} onChange={(photos) => patch({ photos })} />
          <p className="flex items-start gap-2 text-sm text-muted">
            <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>
              {copy.chatEncryption.note}{" "}
              <Link href="/chat-privacy" className="font-bold underline underline-offset-4">
                {copy.chatEncryption.link}
              </Link>
            </span>
          </p>
        </>
      )}
      {step === 1 && <BasicsStep
          draft={draft}
          catalog={catalog}
          birthDateLocked={false}
          maxAge={maxAge}
          allowedYears={allowedYears ?? undefined}
          notified={notified}
          onNotify={async () => {
            try {
              await setYearWaitlist(getSupabase(), draft.userId, true);
              setNotified(true);
            } catch {
              setError(copy.yearGate.failed);
            }
          }}
          onChange={patch}
        />}
      {step === 2 && <IntentStep draft={draft} catalog={catalog} onChange={patch} />}
      {step === 3 && <StickersStep draft={draft} catalog={catalog} onChange={patch} />}
      {step === 4 && <PromptsStep draft={draft} catalog={catalog} onChange={patch} />}
      {step === 5 && <PrivacyStep draft={draft} catalog={catalog} onChange={patch} />}
      {step === 6 && (
        <HandleStep
          draft={draft}
          savedHandle={savedHandle}
          findable={findable}
          onChange={(handle) => patch({ handle })}
          onFindable={setFindable}
          onState={setHandleState}
        />
      )}

      <div className="sticky bottom-0 -mx-5 flex flex-col gap-3 bg-surface/95 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button onClick={onContinue} disabled={busy || !ready}>
          {busy ? c.saving : last ? c.finish : c.continue}
        </Button>
      </div>

      {confirming && (
        <BottomSheet
          title={c.basics.confirm.title}
          onClose={() => setConfirming(false)}
          footer={
            <>
              <Button
                onClick={() => {
                  setConfirmedBirth(draft.birthDate);
                  setConfirming(false);
                  next();
                }}
              >
                {c.basics.confirm.yes}
              </Button>
              <Button variant="ghost" onClick={() => setConfirming(false)}>
                {c.basics.confirm.change}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-2 pb-2">
            <p className="font-display text-4xl font-bold text-indigo dark:text-ink">{c.basics.confirm.age(ageOn(draft.birthDate))}</p>
            <p className="text-lg text-muted">{c.basics.confirm.body}</p>
          </div>
        </BottomSheet>
      )}
    </div>
  );
}
