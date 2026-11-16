"use client";

import { motion } from "motion/react";
import { Lock, Plus, X } from "lucide-react";
import {
  MAX_INTERESTS,
  MAX_PROMPTS,
  MIN_PROMPTS,
  PROMPT_MAX_LENGTH,
  copy,
  intentLabels,
  type Intent,
  type MyProfile,
  type OnboardingCatalog,
} from "@campus/shared";
import { Sticker, cx } from "@/components/ui";
import { Field, StepHeading, Toggle, inputClass } from "./fields";

type StepProps = {
  draft: MyProfile;
  catalog: OnboardingCatalog;
  onChange: (patch: Partial<MyProfile>) => void;
};

// ---- Intent -----------------------------------------------------------------

const INTENTS = Object.keys(intentLabels) as Intent[];

export function IntentStep({ draft, onChange }: StepProps) {
  const c = copy.onboarding.intent;
  const hint: Record<Intent, string> = {
    relationship: c.relationshipHint,
    getting_to_know: c.getting_to_knowHint,
    friendship_first: c.friendship_firstHint,
  };
  return (
    <div className="flex flex-col gap-5">
      <StepHeading title={c.title} body={c.body} />
      <div role="radiogroup" aria-label={c.title} className="flex flex-col gap-3">
        {INTENTS.map((key) => {
          const selected = draft.intent === key;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange({ intent: key })}
              className={cx(
                "flex min-h-20 flex-col items-start justify-center gap-0.5 rounded-3xl px-5 py-4 text-left transition-transform active:scale-[0.98]",
                selected ? "bg-indigo text-cream shadow-chunky-indigo" : "bg-card text-ink shadow-soft ring-2 ring-outline",
              )}
            >
              <span className="font-display text-xl font-semibold">{intentLabels[key]}</span>
              <span className={cx("text-sm", selected ? "text-cream/80" : "text-muted")}>{hint[key]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---- Stickers ---------------------------------------------------------------

export function StickersStep({ draft, catalog, onChange }: StepProps) {
  const c = copy.onboarding.stickers;
  // Only tags still in the catalog count: an archived one a student had drops off when they save.
  const available = new Set(catalog.interests.map((t) => t.id));
  const picked = new Set(draft.interestIds.filter((id) => available.has(id)));
  const full = picked.size >= MAX_INTERESTS;

  function toggle(id: number) {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else if (!full) next.add(id);
    onChange({ interestIds: [...next] });
  }

  // Grouped the way admins arranged them. Tags without a known category go last, under "More".
  const known = new Set(catalog.categories.map((g) => g.id));
  const groups = [
    ...catalog.categories.map((g) => ({ key: `c${g.id}`, label: g.label, tags: catalog.interests.filter((t) => t.category_id === g.id) })),
    { key: "other", label: catalog.categories.length ? c.other : null, tags: catalog.interests.filter((t) => t.category_id == null || !known.has(t.category_id)) },
  ].filter((g) => g.tags.length > 0);
  let n = 0;

  return (
    <div className="flex flex-col gap-5">
      <StepHeading title={c.title} body={c.body} />
      <p className="text-sm font-semibold" aria-live="polite">
        {picked.size === 0 ? c.needOne : c.count(picked.size, MAX_INTERESTS)}
      </p>
      {groups.map((g) => (
      <section key={g.key} aria-label={g.label ?? undefined} className="flex flex-col gap-2">
        {g.label && <h3 className="text-xs font-bold tracking-wide text-muted uppercase">{g.label}</h3>}
      <ul className="flex flex-wrap gap-3">
        {g.tags.map((t) => {
          const on = picked.has(t.id);
          const i = n++;
          return (
            <li key={t.id}>
              {/* Picking a sticker gives it a quick wobble. `initial={false}` keeps ones that were already picked still on load. */}
              <motion.button
                type="button"
                aria-pressed={on}
                disabled={!on && full}
                onClick={() => toggle(t.id)}
                initial={false}
                animate={on ? { rotate: [0, -7, 6, -3, 0], scale: [1, 1.1, 1] } : { rotate: 0, scale: 1 }}
                whileTap={{ scale: 0.94 }}
                transition={{ duration: 0.28 }}
                className={cx("rounded-xl disabled:opacity-40", on && "ring-4 ring-indigo dark:ring-ink")}
              >
                <Sticker label={t.emoji ? `${t.emoji} ${t.label}` : t.label} index={i} muted={!on} />
              </motion.button>
            </li>
          );
        })}
      </ul>
      </section>
      ))}
    </div>
  );
}

// ---- Prompts ----------------------------------------------------------------

export function PromptsStep({ draft, catalog, onChange }: StepProps) {
  const c = copy.onboarding.prompts;
  // Always show at least the minimum number of slots.
  const rows = [...draft.prompts];
  while (rows.length < MIN_PROMPTS) rows.push({ position: rows.length + 1, questionId: 0, answer: "" });

  const chosen = new Set(rows.map((r) => r.questionId).filter((id) => id > 0));

  function update(i: number, patch: Partial<(typeof rows)[number]>) {
    onChange({ prompts: rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)) });
  }

  return (
    <div className="flex flex-col gap-5">
      <StepHeading title={c.title} body={c.body} />

      {rows.map((row, i) => (
        <div key={i} className="flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-soft">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-muted">{c.question(i + 1)}</span>
            {rows.length > MIN_PROMPTS && (
              <button
                type="button"
                aria-label={c.removePrompt}
                onClick={() => onChange({ prompts: rows.filter((_, idx) => idx !== i) })}
                className="flex size-11 items-center justify-center rounded-full bg-sunk text-muted"
              >
                <X aria-hidden className="size-4" />
              </button>
            )}
          </div>
          <select
            aria-label={`${c.choose} ${i + 1}`}
            value={row.questionId || ""}
            onChange={(e) => update(i, { questionId: Number(e.target.value) || 0 })}
            className={inputClass}
          >
            <option value="">{c.choose}</option>
            {catalog.questions.map((q) => (
              <option key={q.id} value={q.id} disabled={chosen.has(q.id) && q.id !== row.questionId}>
                {q.text}
              </option>
            ))}
          </select>
          <Field label={c.answer} htmlFor={`prompt-answer-${i}`} hint={c.remaining(PROMPT_MAX_LENGTH - row.answer.length)}>
            <textarea
              id={`prompt-answer-${i}`}
              rows={3}
              maxLength={PROMPT_MAX_LENGTH}
              value={row.answer}
              onChange={(e) => update(i, { answer: e.target.value })}
              className="w-full resize-none rounded-input border-2 border-line bg-card p-4 text-base outline-none focus:border-indigo focus:ring-4 focus:ring-coral-tint dark:focus:border-muted"
            />
          </Field>
        </div>
      ))}

      {rows.length < MAX_PROMPTS && (
        <button
          type="button"
          onClick={() => onChange({ prompts: [...rows, { position: rows.length + 1, questionId: 0, answer: "" }] })}
          className="flex min-h-12 items-center justify-center gap-2 font-bold text-coral-text"
        >
          <Plus aria-hidden className="size-5" /> {c.add}
        </button>
      )}
    </div>
  );
}

// ---- Privacy ----------------------------------------------------------------
// A safety-adjacent screen: plain, calm wording, no jokes.

export function PrivacyStep({ draft, catalog, onChange }: StepProps) {
  const c = copy.onboarding.privacy;
  return (
    <div className="flex flex-col gap-5">
      <StepHeading title={c.title} body={c.body} />

      <Field label={c.hall} htmlFor="hall">
        <select
          id="hall"
          value={draft.hallId ?? ""}
          onChange={(e) => onChange({ hallId: e.target.value || null })}
          className={inputClass}
        >
          <option value="">{c.hallPlaceholder}</option>
          {catalog.halls.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </select>
      </Field>

      <Toggle label={c.showHall} note={c.showHallNote} checked={draft.showHall} onChange={(v) => onChange({ showHall: v })} />
      <Toggle label={c.showYear} note={c.showYearNote} checked={draft.showYear} onChange={(v) => onChange({ showYear: v })} />
      <Toggle label={c.showAge} note={c.showAgeNote} checked={draft.showAge} onChange={(v) => onChange({ showAge: v })} />

      <div className="flex gap-3 rounded-2xl bg-trust p-4 text-cream">
        <Lock aria-hidden className="mt-0.5 size-5 shrink-0" />
        <p className="text-sm leading-relaxed">{c.alwaysPrivate}</p>
      </div>
    </div>
  );
}
