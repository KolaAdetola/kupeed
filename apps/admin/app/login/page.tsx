"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { APP_NAME } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

/** Moderators sign in with an email code. Only accounts in public.staff get past the gate. */
export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const sb = getSupabase();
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
    router.replace("/");
    router.refresh();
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
              <Input id="email" type="email" autoComplete="email" required disabled={sent} value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            {sent && (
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
              {busy ? "Please wait…" : sent ? "Sign in" : "Send code"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
