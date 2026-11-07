"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { CODE_LENGTH, MIN_PASSWORD_LENGTH, copy, recordConsents } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote } from "@/components/ui";
import { AgreeToLegalLabel, ConsentCheckbox } from "@/components/consent-checkbox";
import { AuthPage, CodeField, EmailField, Heading, PasswordField, authErrorMessage } from "../auth-ui";

const c = copy.auth;

/**
 * New students: choose an email and a password, then confirm the email once with a
 * 6-digit code. That code is the only one they're ever asked for (apart from resetting
 * a forgotten password): from then on they log in with the password.
 */
export function SignUpForm() {
  const router = useRouter();
  const [step, setStep] = useState<"form" | "code">("form");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const cleanEmail = email.trim().toLowerCase();
  // Record what they agreed to as soon as they have a session. If this fails, the consent gate asks again
  // before they can use the app, so nobody gets in without it being on record.
  const enter = async (userId?: string) => {
    if (userId) {
      await recordConsents(getSupabase(), userId, [
        { document: "terms" },
        { document: "privacy" },
        { document: "guidelines" },
      ]).catch(() => {});
    }
    router.replace("/today");
    router.refresh();
  };

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error } = await getSupabase().auth.signUp({ email: cleanEmail, password });
    setBusy(false);
    if (error) return setError(authErrorMessage(error));
    // If the project doesn't require email confirmation, Supabase signs them straight in.
    if (data.session) return enter(data.session.user.id);
    // Otherwise a code was emailed. We say this whether or not the address already had an
    // account, so nobody can use this screen to find out who's on the app.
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
        <Heading title={c.signUp.title} body={c.signUp.body} />
        <EmailField value={email} onChange={setEmail} />
        <PasswordField label={c.choosePassword} value={password} onChange={setPassword} mode="new" showHint />
        {error && <ErrorNote>{error}</ErrorNote>}
        <ConsentCheckbox checked={agreed} onChange={setAgreed}>
          <AgreeToLegalLabel />
        </ConsentCheckbox>
        <div className="flex gap-3 rounded-2xl bg-trust p-4 text-cream">
          <Lock aria-hidden className="mt-0.5 size-5 shrink-0" />
          <p className="text-sm leading-relaxed">{c.ageNote}</p>
        </div>
        <div className="mt-auto flex flex-col gap-4">
          <Button type="submit" disabled={busy || !agreed || !email || password.length < MIN_PASSWORD_LENGTH}>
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
