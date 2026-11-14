"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import {
  CODE_LENGTH,
  INVITE_CODE_LENGTH,
  MIN_PASSWORD_LENGTH,
  checkSignupEmail,
  copy,
  recordConsents,
  redeemInviteCode,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { INVITE_CODES_ENABLED, INVITE_PROBLEM_KEY, SITE_URL } from "@/lib/features";
import { Button, ErrorNote } from "@/components/ui";
import { AgreeToLegalLabel, ConsentCheckbox } from "@/components/consent-checkbox";
import { AuthPage, CodeField, EmailField, Heading, InviteCodeField, PasswordField, authErrorMessage } from "../auth-ui";

const c = copy.auth;

// If the project does ask for an emailed code, the invite code is kept until the account is confirmed.
const INVITE_KEY = "kupeed-invite";
const remember = (key: string, value: string | null) => {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    /* private window: the code is still in memory for this visit */
  }
};
const recall = (key: string) => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * New students: an email, a password and the invite code from their campus representative. The code verifies them and
 * puts them at their school, so there is nothing else to confirm. (If the project is set to email a 6-digit code, that
 * step still appears, and the invite code is used right after it.)
 */
export function SignUpForm() {
  const router = useRouter();
  const [step, setStep] = useState<"form" | "code">("form");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [invite, setInvite] = useState("");
  const [code, setCode] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [notOpen, setNotOpen] = useState<string | null>(null);
  // Invite codes off: a personal address can't be verified, so say so before creating an account.
  const [notSchool, setNotSchool] = useState(false);

  const cleanEmail = email.trim().toLowerCase();

  // Record what they agreed to as soon as they have a session. If this fails, the consent gate asks again
  // before they can use the app, so nobody gets in without it being on record. Then use the invite code.
  const enter = async (userId?: string) => {
    const sb = getSupabase();
    if (userId) {
      await recordConsents(sb, userId, [{ document: "terms" }, { document: "privacy" }, { document: "guidelines" }]).catch(() => {});
    }
    const wanted = INVITE_CODES_ENABLED ? invite || recall(INVITE_KEY) || "" : "";
    remember(INVITE_KEY, null);
    let destination = "/today";
    if (wanted) {
      try {
        const result = await redeemInviteCode(sb, wanted);
        if (!result.ok) {
          remember(INVITE_PROBLEM_KEY, c.signUp.inviteInvalid);
          destination = "/verify";
        }
      } catch (e) {
        const hint = (e as { hint?: string }).hint;
        remember(INVITE_PROBLEM_KEY, hint === "invite_rate" ? c.signUp.inviteTooMany : c.signUp.inviteInvalid);
        destination = "/verify";
      }
    } else if (INVITE_CODES_ENABLED) {
      destination = "/verify";
    }
    router.replace(destination);
    router.refresh();
  };

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotOpen(null);
    setNotSchool(false);
    const sb = getSupabase();

    // A school that isn't open yet can't sign up: they join the waitlist instead.
    try {
      const pre = await checkSignupEmail(sb, cleanEmail);
      if (pre.status === "waitlist") {
        setBusy(false);
        setNotOpen(pre.short_name ?? "your school");
        return;
      }
      if (!INVITE_CODES_ENABLED && pre.matched === false) {
        setBusy(false);
        setNotSchool(true);
        return;
      }
    } catch {
      /* the database enforces it anyway: carry on */
    }

    const { data, error } = await sb.auth.signUp({ email: cleanEmail, password });
    setBusy(false);
    if (error) return setError(authErrorMessage(error));
    // If the project doesn't require email confirmation, Supabase signs them straight in.
    if (data.session) return enter(data.session.user.id);
    // Otherwise a code was emailed. We say this whether or not the address already had an account, so nobody can
    // use this screen to find out who's on the app. The invite code waits until they have confirmed.
    if (INVITE_CODES_ENABLED) remember(INVITE_KEY, invite);
    setStep("code");
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error } = await getSupabase().auth.verifyOtp({ email: cleanEmail, token: code.trim(), type: "signup" });
    if (error) {
      setError(c.errors.badCode);
      setBusy(false);
      return;
    }
    await enter(data.user?.id);
  }

  async function resend() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const { error } = await getSupabase().auth.resend({ type: "signup", email: cleanEmail });
    setBusy(false);
    if (error) return setError(authErrorMessage(error));
    setNotice(c.signUp.resent);
  }

  if (step === "code") {
    return (
      <AuthPage backHref="/welcome">
        <form onSubmit={verify} className="flex flex-1 flex-col gap-6">
          <Heading title={c.signUp.codeTitle} body={c.signUp.codeBody(cleanEmail)} />
          <CodeField value={code} onChange={setCode} />
          {error && <ErrorNote>{error}</ErrorNote>}
          {notice && (
            <p role="status" className="rounded-2xl bg-mint-tint px-4 py-3 text-sm font-semibold text-ink-fixed">
              {notice}
            </p>
          )}
          <div className="flex flex-col items-start gap-3">
            <button type="button" onClick={resend} disabled={busy} className="text-sm font-bold text-coral-text underline underline-offset-4">
              {c.signUp.resend}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep("form");
                setCode("");
                setError(null);
                setNotice(null);
              }}
              className="text-sm font-bold text-coral-text underline underline-offset-4"
            >
              {c.signUp.wrongEmail}
            </button>
          </div>
          <div className="flex flex-col gap-2 rounded-2xl bg-sunny-tint p-4 text-sm text-ink-fixed">
            <p>{c.signUp.noCode}</p>
            <p className="flex flex-wrap gap-x-4 gap-y-1 font-bold">
              <Link href="/sign-in" className="underline underline-offset-4">
                {c.logIn.submit}
              </Link>
              <Link href="/forgot-password" className="underline underline-offset-4">
                {c.logIn.forgot}
              </Link>
            </p>
          </div>
          <Button type="submit" disabled={busy || code.length !== CODE_LENGTH} className="mt-auto">
            {busy ? c.signUp.verifying : c.signUp.verify}
          </Button>
        </form>
      </AuthPage>
    );
  }

  return (
    <AuthPage backHref="/welcome">
      <form onSubmit={create} className="flex flex-1 flex-col gap-6">
        <Heading title={INVITE_CODES_ENABLED ? c.signUp.title : c.signUp.titleSchool} body={INVITE_CODES_ENABLED ? c.signUp.body : c.signUp.bodySchool} />
        <EmailField value={email} onChange={setEmail} />
        <PasswordField label={c.choosePassword} value={password} onChange={setPassword} mode="new" showHint />
        {INVITE_CODES_ENABLED && <InviteCodeField value={invite} onChange={setInvite} />}
        {error && <ErrorNote>{error}</ErrorNote>}
        {notSchool && (
          <div role="status" className="flex flex-col gap-2 rounded-2xl bg-sunny-tint p-4 text-ink-fixed">
            <p className="font-bold">{c.signUp.schoolEmailOnly}</p>
            <p className="text-sm">{c.signUp.schoolEmailOnlyBody}</p>
            {SITE_URL && (
              <a href={`${SITE_URL}/#waitlist`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">
                {c.signUp.joinWaitlist}
              </a>
            )}
          </div>
        )}
        {notOpen && (
          <div role="status" className="flex flex-col gap-2 rounded-2xl bg-sunny-tint p-4 text-ink-fixed">
            <p className="font-bold">{c.signUp.notOpen(notOpen)}</p>
            <p className="text-sm">{c.signUp.notOpenBody}</p>
            {SITE_URL && (
              <a href={`${SITE_URL}/#waitlist`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">
                {c.signUp.joinWaitlist}
              </a>
            )}
          </div>
        )}
        <ConsentCheckbox checked={agreed} onChange={setAgreed}>
          <AgreeToLegalLabel />
        </ConsentCheckbox>
        <div className="flex gap-3 rounded-2xl bg-trust p-4 text-cream">
          <Lock aria-hidden className="mt-0.5 size-5 shrink-0" />
          <p className="text-sm leading-relaxed">{c.ageNote}</p>
        </div>
        <div className="mt-auto flex flex-col gap-4">
          <Button type="submit" disabled={busy || !agreed || !email || password.length < MIN_PASSWORD_LENGTH || (INVITE_CODES_ENABLED && invite.length !== INVITE_CODE_LENGTH)}>
            {busy ? c.signUp.submitting : c.signUp.submit}
          </Button>
          <p className="flex flex-wrap items-center justify-center gap-x-1.5 text-center text-sm text-muted">
            {c.signUp.haveAccount}
            <Link href="/sign-in" className="inline-flex min-h-11 items-center font-bold text-coral-text underline underline-offset-4">
              {c.signUp.logIn}
            </Link>
          </p>
        </div>
      </form>
    </AuthPage>
  );
}
