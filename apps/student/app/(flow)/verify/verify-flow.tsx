"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Clock, Lock, Upload } from "lucide-react";
import {
  BUCKETS,
  compressImage,
  friendlyError,
  copy,
  getMyVerification,
  INVITE_CODE_LENGTH,
  LEGAL_PATHS,
  redeemInviteCode,
  recordConsents,
  ownedPath,
  submitIdVerification,
  type MyVerification,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { INVITE_CODES_ENABLED, INVITE_PROBLEM_KEY, SITE_URL } from "@/lib/features";
import { InviteCodeField } from "@/app/(public)/auth-ui";
import { ConsentCheckbox } from "@/components/consent-checkbox";
import { ErrorNote, Spinner, VerificationPill, VerifiedBadge, buttonClass } from "@/components/ui";

export function VerifyFlow() {
  const router = useRouter();
  const [state, setState] = useState<MyVerification | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [idConsent, setIdConsent] = useState(false);
  const [invite, setInvite] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const v = copy.verification.invite;

  // If the code didn't work at sign-up, say so here (once).
  useEffect(() => {
    try {
      const problem = sessionStorage.getItem(INVITE_PROBLEM_KEY);
      if (problem) {
        sessionStorage.removeItem(INVITE_PROBLEM_KEY);
        // eslint-disable-next-line react-hooks/set-state-in-effect -- read once on arrival
        setError(problem);
      }
    } catch {
      /* private window */
    }
  }, []);

  async function redeem(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await redeemInviteCode(getSupabase(), invite);
      if (!result.ok) {
        setError(v.invalid);
        return;
      }
      await load();
      router.refresh();
    } catch (err) {
      setError((err as { hint?: string }).hint === "invite_rate" ? v.tooMany : friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  const load = useCallback(async () => {
    try {
      setState(await getMyVerification(getSupabase()));
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const sb = getSupabase();
      const { data } = await sb.auth.getUser();
      if (!data.user) throw new Error("Please sign in again");
      // Their agreement goes on record before the photo is uploaded or looked at.
      await recordConsents(sb, data.user.id, [{ document: "id_processing" }]);
      // Larger and sharper than profile photos so reviewers can read the card.
      const img = await compressImage(file, { maxEdge: 1600, quality: 0.85 });
      const path = ownedPath(data.user.id, img.ext);
      const { error: upErr } = await sb.storage
        .from(BUCKETS.studentIds)
        .upload(path, img.blob, { contentType: img.blob.type, upsert: false });
      if (upErr) throw upErr;
      await submitIdVerification(sb, path);
      await load();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  if (error && !state) return <ErrorNote>{error}</ErrorNote>;
  if (!state) return <Spinner />;

  const back = (
    <Link href="/me" aria-label="Back" className="flex size-12 items-center justify-center rounded-2xl bg-card text-indigo shadow-soft dark:text-ink">
      <ArrowLeft className="size-5" />
    </Link>
  );

  if (state.status === "verified") {
    return (
      <div className="flex flex-col items-center gap-5 pt-6 text-center">
        <div className="self-start">{back}</div>
        <div className="flex size-48 items-center justify-center rounded-full bg-mint-tint">
          <VerifiedBadge bounce />
        </div>
        <h1 className="font-display text-4xl font-bold text-indigo dark:text-ink">{copy.verification.verified}</h1>
        <p className="text-muted">{state.campus ? v.verifiedBody(state.campus.short_name) : v.verifiedBodyNoCampus}</p>
        <Link href="/today" className={buttonClass("primary", "mt-4")}>
          See today&rsquo;s people
        </Link>
      </div>
    );
  }

  if (state.status === "pending") {
    return (
      <div className="flex flex-col items-center gap-5 pt-6 text-center">
        <div className="self-start">{back}</div>
        <div className="flex size-44 items-center justify-center rounded-full bg-sunny-tint">
          <span className="flex size-28 animate-float items-center justify-center rounded-[36px] bg-sunny text-ink-fixed shadow-[0_6px_0_var(--color-sunny-deep)]">
            <Clock aria-hidden className="size-14" />
          </span>
        </div>
        <VerificationPill status="pending" />
        <h1 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">{copy.verification.pending}</h1>
        <p className="text-muted">
          {copy.verification.pendingBody} Usually within {state.review_target_hours} hours.
        </p>
        <Link href="/onboarding" className={buttonClass("primary", "mt-4")}>
          Set up my profile while I wait
        </Link>
      </div>
    );
  }

  // Not verified, invite codes are hidden and ID checks are off: the way in is a school email. Say so calmly.
  if (!state.id_upload_enabled && !INVITE_CODES_ENABLED) {
    const s = copy.verification.schoolOnly;
    return (
      <div className="flex flex-col gap-5">
        <VerificationPill status={state.status} />
        <h1 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">{s.title}</h1>
        <p className="text-muted">{s.body}</p>
        {SITE_URL && (
          <a href={`${SITE_URL}/#waitlist`} className="inline-flex min-h-11 items-center font-bold text-coral-text underline underline-offset-4">
            {s.waitlist}
          </a>
        )}
        <button
          type="button"
          className={buttonClass("primary")}
          onClick={async () => {
            await getSupabase().auth.signOut();
            router.replace("/sign-up");
            router.refresh();
          }}
        >
          {s.logOut}
        </button>
      </div>
    );
  }

  // Not verified yet, and ID checks are off: the way in is an invite code from a campus representative.
  if (!state.id_upload_enabled) {
    return (
      <form onSubmit={redeem} className="flex flex-col gap-5">
        {back}
        <VerificationPill status={state.status} />
        <h1 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">{v.title}</h1>
        <p className="text-muted">{v.body}</p>
        <InviteCodeField value={invite} onChange={setInvite} />
        {error && <ErrorNote>{error}</ErrorNote>}
        <button
          type="submit"
          disabled={busy || invite.length !== INVITE_CODE_LENGTH}
          className={buttonClass("primary", "disabled:opacity-60")}
        >
          {busy ? v.submitting : v.submit}
        </button>
        <p className="text-sm text-muted">{v.noCode}</p>
      </form>
    );
  }

  // unverified, rejected or re-upload requested → upload a student ID
  const reason = state.latest_request?.reject_reason;
  return (
    <div className="flex flex-col gap-5">
      {back}
      <VerificationPill status={state.status} />
      <h1 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">
        {state.status === "unverified" ? "Verify with your student ID" : "Let’s try that again"}
      </h1>
      <p className="text-muted">
        {reason
          ? `Reason: ${reason}. Make sure all four corners are visible and the text is sharp.`
          : "No school email? No problem. Upload the front of your student ID card and a real person will check it."}
      </p>

      <ConsentCheckbox checked={idConsent} onChange={setIdConsent}>
        {copy.legal.idConsent.label}{" "}
        <a href={LEGAL_PATHS.privacy} target="_blank" rel="noopener" className="font-bold text-coral-text underline underline-offset-4">
          {copy.legal.idConsent.more}
        </a>
      </ConsentCheckbox>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        aria-label="Student ID photo"
        onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
      />
      <button
        type="button"
        disabled={busy || !idConsent}
        onClick={() => fileRef.current?.click()}
        className="flex items-center gap-4 rounded-3xl border-[2.5px] border-dashed border-[#c3bfe5] bg-card p-5 text-left"
      >
        <span className="flex size-13 shrink-0 items-center justify-center rounded-2xl bg-lilac text-indigo">
          <Upload aria-hidden className="size-6" />
        </span>
        <span className="flex flex-col">
          <span className="font-bold">{busy ? "Uploading…" : "Upload your student ID card"}</span>
          <span className="text-sm text-muted">Front side, all four corners visible</span>
        </span>
      </button>

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="flex gap-3 rounded-2xl bg-trust p-4 text-cream">
        <Lock aria-hidden className="mt-0.5 size-5 shrink-0" />
        <p className="text-sm leading-relaxed">{copy.verification.idPrivacy}</p>
      </div>

      <p className="text-sm text-muted">
        Have a school email after all?{" "}
        <button
          type="button"
          className="font-bold text-coral-text underline underline-offset-4"
          onClick={async () => {
            await getSupabase().auth.signOut();
            router.replace("/sign-up");
            router.refresh();
          }}
        >
          Sign in with it instead
        </button>
      </p>
    </div>
  );
}
