"use client";

import { useEffect, useState, type RefObject } from "react";
import { Check } from "lucide-react";
import {
  REPORT_DETAILS_MAX_LENGTH,
  copy,
  friendlyError,
  loadReportCategories,
  submitReport,
  type ProfileCard,
  type ReportCategory,
  type ReportResult,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote, cx } from "@/components/ui";

const c = copy.report;

/**
 * Report flow. Serious voice: plain, reassuring, says what happens next and who sees what.
 * The reporter is never blamed, and nothing here tells the other person.
 */
export function ReportForm({
  other,
  matchId,
  headingRef,
  onBack,
  onLeave,
}: {
  other: ProfileCard;
  matchId: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
  onLeave: () => void;
}) {
  const [categories, setCategories] = useState<ReportCategory[] | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [details, setDetails] = useState("");
  const [includeChat, setIncludeChat] = useState(true);
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReportResult | null>(null);

  useEffect(() => {
    loadReportCategories(getSupabase())
      .then(setCategories)
      .catch(() => setCategories([]));
  }, []);

  async function submit() {
    if (categoryId === null) return setError(c.needReason);
    setBusy(true);
    setError(null);
    try {
      setResult(
        await submitReport(getSupabase(), {
          reportedId: other.user_id,
          categoryId,
          source: "chat",
          matchId,
          details: details.trim() || null,
          includeChat,
          alsoBlock,
        }),
      );
    } catch (e) {
      // These messages are written for students (for example the daily report limit).
      setError(friendlyError(e, copy.chatSafety.failed));
      setBusy(false);
    }
  }

  if (result) {
    return (
      <div className="flex flex-col gap-4">
        <span className="flex size-12 items-center justify-center rounded-full bg-mint-tint text-mint-deep">
          <Check aria-hidden className="size-6" />
        </span>
        <h2 id="safety-title" ref={headingRef} tabIndex={-1} className="font-display text-2xl font-bold text-indigo outline-none dark:text-ink">
          {c.doneTitle}
        </h2>
        <p className="text-muted">{copy.safety.reportThanks}</p>
        <p>{c.doneBody(result.ref)}</p>
        {result.blocked && <p className="text-muted">{c.doneBlocked}</p>}
        <Button variant="trust" onClick={onLeave}>
          {c.doneCta}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 id="safety-title" ref={headingRef} tabIndex={-1} className="font-display text-2xl font-bold text-indigo outline-none dark:text-ink">
        {c.title}
      </h2>
      <p className="text-muted">{c.intro}</p>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold">{c.reason}</legend>
        {!categories ? (
          <p className="text-sm text-muted">{c.loadingReasons}</p>
        ) : (
          categories.map((cat) => (
            <label
              key={cat.id}
              className={cx(
                "flex min-h-12 items-center gap-3 rounded-2xl bg-card px-4 py-2.5 text-left font-semibold shadow-soft",
                categoryId === cat.id ? "ring-2 ring-indigo dark:ring-ink" : "ring-2 ring-outline",
              )}
            >
              <input
                type="radio"
                name="report-reason"
                className="size-4"
                checked={categoryId === cat.id}
                onChange={() => {
                  setCategoryId(cat.id);
                  setError(null);
                }}
              />
              {cat.label}
            </label>
          ))
        )}
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="report-details" className="text-sm font-semibold">
          {c.details}
        </label>
        <textarea
          id="report-details"
          rows={3}
          maxLength={REPORT_DETAILS_MAX_LENGTH}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          className="w-full resize-none rounded-input border-2 border-line bg-card p-4 text-base outline-none focus:border-indigo focus:ring-4 focus:ring-coral-tint dark:focus:border-muted"
        />
        <p className="text-sm text-muted">{c.detailsHint(REPORT_DETAILS_MAX_LENGTH - details.length)}</p>
      </div>

      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 size-5" checked={includeChat} onChange={(e) => setIncludeChat(e.target.checked)} />
        <span className="flex flex-col">
          <span className="font-semibold">{c.includeChat}</span>
          <span className="text-sm text-muted">{c.includeChatHint}</span>
        </span>
      </label>

      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 size-5" checked={alsoBlock} onChange={(e) => setAlsoBlock(e.target.checked)} />
        <span className="flex flex-col">
          <span className="font-semibold">{c.alsoBlock}</span>
          <span className="text-sm text-muted">{c.alsoBlockHint}</span>
        </span>
      </label>

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="flex flex-col gap-3">
        <Button variant="trust" disabled={busy || !categories} onClick={submit}>
          {busy ? c.sending : c.submit}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onBack}>
          {copy.chatSafety.cancel}
        </Button>
      </div>
    </div>
  );
}
