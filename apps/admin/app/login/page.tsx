"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { APP_NAME } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

/**
 * Moderators sign in with email + password, or with an emailed code as a fallback.
 * Either way only accounts in public.staff get past the gate (proxy.ts checks it).
 * Errors are deliberately vague: they never say whether an email has an account.
 */
export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"password" | "code">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function done() {
    router.replace("/");
    router.refresh();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const sb = getSupabase();

    if (mode === "password") {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      setBusy(false);
      if (error) return setError("That email and password didn’t work.");
      return done();
    }

    if (!sent) {
      // shouldCreateUser: false → the dashboard never creates accounts.
      const { error } = await sb.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false } });
      setBusy(false);
      if (error) return setError("We couldn’t send a code to that address.");
      setSent(true);
      return;
    }
    const { error } = await sb.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) return setError("That code didn’t work.");
    done();
  }

  function switchMode() {
    setMode(mode === "password" ? "code" : "password");
    setSent(false);
    setCode("");
    setError(null);
  }

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardContent className="flex flex-col gap-5 py-8">
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-xl bg-indigo text-cream">
              <ShieldCheck aria-hidden className="size-6" />
            </span>
            <div>
              <h1 className="font-display text-xl font-semibold text-indigo dark:text-ink">{APP_NAME} Admin</h1>
              <p className="text-sm text-muted">Safety &amp; moderation</p>
            </div>
          </div>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="email">Work email</Label>
              <Input id="email" type="email" autoComplete="email" required disabled={mode === "code" && sent} value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            {mode === "password" && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="password">Password</Label>
                <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
            )}
            {mode === "code" && sent && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="code">6-digit code</Label>
                <Input
                  id="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  className="text-center text-lg tracking-[0.4em]"
                />
              </div>
            )}
            {error && <p role="alert" className="rounded-md bg-coral-tint px-3 py-2 text-sm font-semibold text-ink-fixed">{error}</p>}
            <Button type="submit" size="lg" disabled={busy}>
              {busy ? "Please wait…" : mode === "code" && !sent ? "Send code" : "Sign in"}
            </Button>
            <button type="button" onClick={switchMode} className="min-h-10 text-sm font-semibold text-muted underline">
              {mode === "password" ? "Email me a code instead" : "Use my password instead"}
            </button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
