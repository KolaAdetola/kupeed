"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { copy } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote } from "@/components/ui";
import { AuthPage, EmailField, Heading, PasswordField, authErrorMessage } from "../auth-ui";

const c = copy.auth;

/** Returning students: email and password, no code. */
export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error) {
      setError(authErrorMessage(error));
      setBusy(false);
      return;
    }
    router.replace("/today");
    router.refresh();
  }

  return (
    <AuthPage backHref="/welcome">
      <form onSubmit={submit} className="flex flex-1 flex-col gap-6">
        <Heading title={c.logIn.title} body={c.logIn.body} />
        <EmailField value={email} onChange={setEmail} />
        <PasswordField label={c.password} value={password} onChange={setPassword} mode="current" />
        {error && <ErrorNote>{error}</ErrorNote>}
        <Link href="/forgot-password" className="inline-flex min-h-11 items-center self-start text-sm font-bold text-coral-text underline underline-offset-4">
          {c.logIn.forgot}
        </Link>
        <div className="mt-auto flex flex-col gap-4">
          <Button type="submit" disabled={busy || !email || !password}>
            {busy ? c.logIn.submitting : c.logIn.submit}
          </Button>
          <p className="flex flex-wrap items-center justify-center gap-x-1.5 text-center text-sm text-muted">
            {c.logIn.newHere}
            <Link href="/sign-up" className="inline-flex min-h-11 items-center font-bold text-coral-text underline underline-offset-4">
              {c.logIn.signUp}
            </Link>
          </p>
        </div>
      </form>
    </AuthPage>
  );
}
