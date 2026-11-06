"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";
import { copy } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote } from "@/components/ui";

/**
 * Email OTP sign-in. The same flow signs up new students.
 * A school email gets verified automatically by a database trigger;
 * any other email goes on to the student ID upload at /verify.
 *
 * Supabase setup: Auth → Email templates → "Magic link" must include
 * {{ .Token }} so students receive a 6-digit code instead of a link.
 */
export default function SignInPage() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (error) return setError(error.message);
    setStep("code");
  }

  async function verifyCode(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: code.trim(),
      type: "email",
    });
    setBusy(false);
    if (error) return setError("That code didn’t work. Check it, or send a new one.");
    router.replace("/today");
    router.refresh();
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 pt-8 pb-8">
      <Link
        href="/welcome"
        aria-label="Back"
        className="flex size-12 items-center justify-center rounded-2xl bg-card text-indigo shadow-soft dark:text-ink"
      >
        <ArrowLeft className="size-5" />
      </Link>

      {step === "email" ? (
        <form onSubmit={sendCode} className="flex flex-1 flex-col gap-6">
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">{copy.signIn.title}</h1>
            <p className="text-muted">{copy.signIn.body}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="email" className="text-sm font-semibold">
              {copy.signIn.emailLabel}
            </label>
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@school.edu.ng"
              className="h-14 rounded-input border-2 border-line bg-card px-4 text-base outline-none focus:border-indigo focus:ring-4 focus:ring-coral-tint dark:focus:border-muted"
            />
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="flex gap-3 rounded-2xl bg-trust p-4 text-cream">
            <Lock aria-hidden className="mt-0.5 size-5 shrink-0" />
            <p className="text-sm leading-relaxed">You must be 18 or older. We never show your email on your profile.</p>
          </div>
          <Button type="submit" disabled={busy || !email} className="mt-auto">
            {busy ? "Sending…" : copy.signIn.sendCode}
          </Button>
        </form>
      ) : (
        <form onSubmit={verifyCode} className="flex flex-1 flex-col gap-6">
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-3xl font-bold text-indigo dark:text-ink">{copy.signIn.codeTitle}</h1>
            <p className="text-muted">{copy.signIn.codeBody(email)}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="code" className="text-sm font-semibold">
              {copy.signIn.codeLabel}
            </label>
            <input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className="font-display h-16 rounded-input border-2 border-line bg-card px-4 text-center text-3xl tracking-[0.5em] outline-none focus:border-indigo focus:ring-4 focus:ring-coral-tint"
            />
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
          <button type="button" onClick={() => sendCode()} disabled={busy} className="self-start text-sm font-bold text-coral-text underline underline-offset-4">
            {copy.signIn.resend}
          </button>
          <Button type="submit" disabled={busy || code.length !== 6} className="mt-auto">
            {busy ? "Checking…" : copy.signIn.verify}
          </Button>
        </form>
      )}
    </main>
  );
}
