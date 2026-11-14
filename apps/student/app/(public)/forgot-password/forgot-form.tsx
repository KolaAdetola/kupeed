"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CODE_LENGTH, MIN_PASSWORD_LENGTH, copy } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { EMAILS_ENABLED } from "@/lib/features";
import { Button, ErrorNote } from "@/components/ui";
import { AuthPage, CodeField, EmailField, Heading, PasswordField, authErrorMessage } from "../auth-ui";

const c = copy.auth;

/**
 * Forgot your password, or never set one (accounts made before passwords existed)?
 * Email, then a code and a new password. Calm and plain: this is account security.
 * It never says whether the email has an account.
 */
export function ForgotForm() {
  const router = useRouter();
  if (!EMAILS_ENABLED) return <EmailsPaused />;
  return <ForgotSteps router={router} />;
}

/** While emails are paused nothing can be sent, so there is nothing to reset with. Calm and short. */
function EmailsPaused() {
  const p = c.emailsPaused;
  return (
    <AuthPage backHref="/sign-in">
      <div className="flex flex-1 flex-col gap-6">
        <Heading title={p.title} body={p.body} />
        <div className="mt-auto">
          <Link href="/sign-in" className="inline-flex min-h-11 items-center font-bold text-coral-text underline underline-offset-4">
            {p.back}
          </Link>
        </div>
      </div>
    </AuthPage>
  );
}

function ForgotSteps({ router }: { router: ReturnType<typeof useRouter> }) {
  const [step, setStep] = useState<"email" | "reset">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [codeAccepted, setCodeAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const cleanEmail = email.trim().toLowerCase();

  /** Returns false (and shows why) only for problems that don't depend on whether the account exists. */
  async function sendCode(): Promise<boolean> {
    const { error } = await getSupabase().auth.resetPasswordForEmail(cleanEmail);
    // Show problems that don't depend on whether the account exists: rate limits, a bad address, or
    // the email failing to send at all (a 5xx). Hiding that last one left people waiting for nothing.
    const sendProblem = error && (error.status === 429 || (error.status ?? 0) >= 500);
    if (error && (sendProblem || error.code === "email_address_invalid" || error.code?.includes("rate_limit"))) {
      setError(authErrorMessage(error));
      return false;
    }
    return true; // an unknown email looks exactly like a known one
  }

  async function submitEmail(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const ok = await sendCode();
    setBusy(false);
    if (ok) setStep("reset");
  }

  async function resend() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const ok = await sendCode();
    setBusy(false);
    if (ok) setNotice(c.forgot.resent);
  }

  async function submitReset(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const sb = getSupabase();

    // The code signs them in; changing the password then needs that session.
    if (!codeAccepted) {
      const { error } = await sb.auth.verifyOtp({ email: cleanEmail, token: code.trim(), type: "recovery" });
      if (error) {
        setError(c.errors.badCode);
        setBusy(false);
        return;
      }
      setCodeAccepted(true);
    }

    const { error } = await sb.auth.updateUser({ password });
    if (error) {
      setError(authErrorMessage(error));
      setBusy(false);
      return;
    }
    router.replace("/today");
    router.refresh();
  }

  if (step === "reset") {
    return (
      <AuthPage backHref="/sign-in">
        <form onSubmit={submitReset} className="flex flex-1 flex-col gap-6">
          <Heading title={c.forgot.codeTitle} body={c.forgot.codeBody(cleanEmail)} />
          {!codeAccepted && <CodeField value={code} onChange={setCode} />}
          <PasswordField id="new-password" label={c.forgot.newPassword} value={password} onChange={setPassword} mode="new" showHint />
          {error && <ErrorNote>{error}</ErrorNote>}
          {notice && (
            <p role="status" className="rounded-2xl bg-mint-tint px-4 py-3 text-sm font-semibold text-ink-fixed">
              {notice}
            </p>
          )}
          {!codeAccepted && (
            <div className="flex flex-col items-start gap-3">
              <button type="button" onClick={resend} disabled={busy} className="text-sm font-bold text-coral-text underline underline-offset-4">
                {c.forgot.resend}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep("email");
                  setCode("");
                  setError(null);
                  setNotice(null);
                }}
                className="text-sm font-bold text-coral-text underline underline-offset-4"
              >
                {c.forgot.wrongEmail}
              </button>
            </div>
          )}
          <Button
            type="submit"
            disabled={busy || (!codeAccepted && code.length !== CODE_LENGTH) || password.length < MIN_PASSWORD_LENGTH}
            className="mt-auto"
          >
            {busy ? c.forgot.saving : c.forgot.submit}
          </Button>
        </form>
      </AuthPage>
    );
  }

  return (
    <AuthPage backHref="/sign-in">
      <form onSubmit={submitEmail} className="flex flex-1 flex-col gap-6">
        <Heading title={c.forgot.title} body={c.forgot.body} />
        <EmailField value={email} onChange={setEmail} />
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="mt-auto flex flex-col gap-4">
          <Button type="submit" disabled={busy || !email}>
            {busy ? c.forgot.sending : c.forgot.send}
          </Button>
          <p className="flex justify-center text-sm">
            <Link href="/sign-in" className="inline-flex min-h-11 items-center font-bold text-coral-text underline underline-offset-4">
              {c.forgot.backToLogIn}
            </Link>
          </p>
        </div>
      </form>
    </AuthPage>
  );
}
