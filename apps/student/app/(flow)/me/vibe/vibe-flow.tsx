"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Check, Lock, Sparkles } from "lucide-react";
import {
  clearVibeAnswer,
  copy,
  intentLabels,
  loadMyProfile,
  loadVibe,
  saveIntent,
  saveVibeAnswer,
  type Intent,
  type VibeQuestion,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote, Spinner, cx } from "@/components/ui";

const c = copy.vibe;
const INTENTS = Object.keys(intentLabels) as Intent[];

/**
 * "Your vibe": one question per screen, every one skippable, answers saved the moment they're picked. The last question is
 * the student's intent ("What are you looking for right now?"), saved to their profile like Edit profile does.
 * ?from=setup shows a short "Want better picks?" intro first (straight after onboarding) and ends on Today.
 */
export function VibeFlow() {
  const router = useRouter();
  const fromSetup = useSearchParams().get("from") === "setup";
  const [data, setData] = useState<{ userId: string; questions: VibeQuestion[]; answers: Record<number, number>; intent: Intent | null } | null>(null);
  const [failed, setFailed] = useState(false);
  // -1 = the intro (setup only), 0..n-1 = the questions, n = intent, n+1 = done.
  const [step, setStep] = useState(fromSetup ? -1 : 0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const sb = getSupabase();
    (async () => {
      try {
        const profile = await loadMyProfile(sb);
        const v = await loadVibe(sb, profile.userId);
        setData({ userId: profile.userId, questions: v.questions, answers: v.answers, intent: profile.intent ?? null });
      } catch {
        setFailed(true);
      }
    })();
  }, []);

  // Each NEW screen (not the first one): focus its heading, so a screen reader hears the question.
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const exit = () => router.replace(fromSetup ? "/today" : "/me");

  if (failed) {
    return (
      <Shell onBack={exit}>
        <ErrorNote>{c.loadFailed}</ErrorNote>
      </Shell>
    );
  }
  if (!data) return <Spinner />;

  const total = data.questions.length + 1; // + the intent question
  const next = () => {
    setError(null);
    setStep((s) => s + 1);
  };

  async function pick(questionId: number, optionId: number) {
    if (!data || saving) return;
    setSaving(true);
    setError(null);
    const before = data.answers;
    setData({ ...data, answers: { ...data.answers, [questionId]: optionId } });
    try {
      await saveVibeAnswer(getSupabase(), data.userId, questionId, optionId);
      window.setTimeout(next, 180); // a beat to see the choice land
    } catch {
      setData({ ...data, answers: before });
      setError(c.failed);
    } finally {
      setSaving(false);
    }
  }

  async function clear(questionId: number) {
    if (!data || saving) return;
    setSaving(true);
    try {
      await clearVibeAnswer(getSupabase(), data.userId, questionId);
      const answers = { ...data.answers };
      delete answers[questionId];
      setData({ ...data, answers });
    } catch {
      setError(c.failed);
    } finally {
      setSaving(false);
    }
  }

  async function pickIntent(intent: Intent) {
    if (!data || saving) return;
    setSaving(true);
    setError(null);
    try {
      await saveIntent(getSupabase(), data.userId, intent);
      setData({ ...data, intent });
      window.setTimeout(next, 180);
    } catch {
      setError(c.failed);
    } finally {
      setSaving(false);
    }
  }

  const heading = "font-display text-3xl font-bold text-indigo outline-none dark:text-ink";

  // ---- Intro (after setup only)
  if (step === -1) {
    return (
      <Shell onBack={exit}>
        <div className="flex flex-1 flex-col justify-center gap-5 text-center">
          <Sparkles aria-hidden className="mx-auto size-12 text-sunny-deep" />
          <h1 ref={headingRef} tabIndex={-1} className={heading}>{c.introTitle}</h1>
          <p className="text-muted">{c.introBody(data.questions.length)}</p>
          <div className="flex flex-col gap-3">
            <Button onClick={() => setStep(0)}>{c.start}</Button>
            <Button variant="secondary" onClick={exit}>{c.notNow}</Button>
          </div>
        </div>
      </Shell>
    );
  }

  // ---- Done
  if (step >= total) {
    return (
      <Shell onBack={exit}>
        <div className="flex flex-1 flex-col justify-center gap-5 text-center">
          <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-mint text-ink-fixed">
            <Check aria-hidden className="size-8" />
          </span>
          <h1 ref={headingRef} tabIndex={-1} className={heading}>{c.doneTitle}</h1>
          <p className="text-muted">{c.doneBody}</p>
          <Button onClick={exit}>{c.finish}</Button>
        </div>
      </Shell>
    );
  }

  const isIntent = step === data.questions.length;
  const q = isIntent ? null : data.questions[step];
  const options = isIntent ? INTENTS.map((i) => ({ id: i, label: intentLabels[i] })) : q!.options.map((o) => ({ id: o.id, label: o.label }));
  const chosen: string | number | null = isIntent ? data.intent : (data.answers[q!.id] ?? null);
  const groupId = `vibe-q-${step}`;

  return (
    <Shell onBack={step === 0 ? exit : () => setStep((s) => s - 1)} backLabel={step === 0 ? copy.profileView.back : c.back}>
      <div className="flex flex-col gap-1">
        <p className="text-sm font-bold text-muted" aria-live="polite">{c.progress(step + 1, total)}</p>
        <div aria-hidden className="h-2 overflow-hidden rounded-full bg-outline/40">
          <div className="h-full rounded-full bg-coral transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${((step + 1) / total) * 100}%` }} />
        </div>
      </div>

      <h1 id={groupId} ref={headingRef} tabIndex={-1} className={heading}>{isIntent ? c.intentQuestion : q!.prompt}</h1>

      <div role="radiogroup" aria-labelledby={groupId} className="flex flex-col gap-3">
        {options.map((o) => {
          const on = chosen === o.id;
          return (
            <button
              key={String(o.id)}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={saving}
              onClick={() => (isIntent ? pickIntent(o.id as Intent) : pick(q!.id, o.id as number))}
              className={cx(
                "flex min-h-14 items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-base font-bold transition-colors",
                // Coral never changes with the theme, so the choice stands out in light and dark (rule 10: ink-fixed on coral).
                on ? "bg-coral text-ink-fixed ring-2 ring-coral" : "bg-card text-ink ring-2 ring-outline",
              )}
            >
              {o.label}
              {on && <Check aria-hidden className="size-5 shrink-0" />}
            </button>
          );
        })}
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="mt-auto flex flex-col gap-2 pt-2">
        <Button variant="secondary" disabled={saving} onClick={next}>
          {c.skip}
        </Button>
        {!isIntent && chosen !== null && (
          <button type="button" disabled={saving} onClick={() => clear(q!.id)} className="min-h-11 text-sm font-bold text-muted underline underline-offset-4">
            {c.clear}
          </button>
        )}
        <button type="button" onClick={exit} className="min-h-11 text-sm font-bold text-coral-text">
          {c.doneForNow}
        </button>
        <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
          <Lock aria-hidden className="size-3.5" /> {c.privacy}
        </p>
      </div>
    </Shell>
  );
}

function Shell({ children, onBack, backLabel }: { children: React.ReactNode; onBack: () => void; backLabel?: string }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <header className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel ?? copy.profileView.back}
          className="flex size-12 items-center justify-center rounded-2xl bg-card text-indigo shadow-soft dark:text-ink"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </button>
        <span className="font-display text-lg font-bold">{c.title}</span>
      </header>
      {children}
    </main>
  );
}
