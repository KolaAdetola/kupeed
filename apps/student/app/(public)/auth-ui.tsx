"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { CODE_LENGTH, MIN_PASSWORD_LENGTH, cleanInviteCode, copy, formatInviteCode } from "@campus/shared";

const c = copy.auth;

export const authInputClass =
  "h-14 w-full rounded-input border-2 border-line bg-card px-4 text-base outline-none focus:border-indigo focus:ring-4 focus:ring-coral-tint dark:focus:border-muted";

/** The page frame shared by log in, sign up and password reset. */
export function AuthPage({ backHref, children }: { backHref: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 pt-8 pb-8">
      <Link
        href={backHref}
        aria-label={c.back}
        className="flex size-12 items-center justify-center rounded-2xl bg-card text-indigo shadow-soft dark:text-ink"
      >
        <ArrowLeft aria-hidden className="size-5" />
      </Link>
      {children}
    </main>
  );
}

export function Heading({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">{title}</h1>
      <p className="text-muted">{body}</p>
    </div>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export function EmailField({
  value,
  onChange,
  readOnly,
}: {
  value: string;
  onChange: (v: string) => void;
  readOnly?: boolean;
}) {
  return (
    <Field id="email" label={c.email}>
      <input
        id="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        required
        readOnly={readOnly}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={c.emailPlaceholder}
        className={authInputClass}
      />
    </Field>
  );
}

/**
 * Password box with a show/hide button. `mode` tells the browser's password manager
 * whether to fill a saved password or offer to save a new one.
 */
export function PasswordField({
  id = "password",
  label,
  value,
  onChange,
  mode,
  showHint,
}: {
  id?: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  mode: "current" | "new";
  showHint?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <Field id={id} label={label} hint={showHint ? c.passwordHint(MIN_PASSWORD_LENGTH) : undefined}>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={mode === "new" ? "new-password" : "current-password"}
          autoCapitalize="none"
          spellCheck={false}
          required
          minLength={mode === "new" ? MIN_PASSWORD_LENGTH : undefined}
          aria-describedby={showHint ? `${id}-hint` : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${authInputClass} pr-14`}
        />
        <button
          type="button"
          aria-label={visible ? c.hidePassword : c.showPassword}
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
          className="absolute top-1/2 right-1 flex size-11 -translate-y-1/2 items-center justify-center rounded-xl text-muted"
        >
          {visible ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
        </button>
      </div>
    </Field>
  );
}

/** The invite code from a campus representative: letters and digits, shown as XXXX-XXXX-XX. */
export function InviteCodeField({ value, onChange, id = "invite" }: { value: string; onChange: (v: string) => void; id?: string }) {
  return (
    <Field id={id} label={copy.auth.signUp.inviteLabel} hint={copy.auth.signUp.inviteHelp}>
      <input
        id={id}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={12}
        required
        placeholder={copy.auth.signUp.invitePlaceholder}
        value={formatInviteCode(value)}
        onChange={(e) => onChange(cleanInviteCode(e.target.value))}
        className="font-display h-16 w-full rounded-input border-2 border-line bg-card px-4 text-center text-2xl tracking-[0.2em] uppercase outline-none focus:border-indigo focus:ring-4 focus:ring-coral-tint dark:focus:border-muted"
      />
    </Field>
  );
}

export function CodeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field id="code" label={c.codeLabel}>
      <input
        id="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern={`[0-9]{${CODE_LENGTH}}`}
        maxLength={CODE_LENGTH}
        required
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        className="font-display h-16 w-full rounded-input border-2 border-line bg-card px-4 text-center text-3xl tracking-[0.5em] outline-none focus:border-indigo focus:ring-4 focus:ring-coral-tint dark:focus:border-muted"
      />
    </Field>
  );
}

type AuthLike = { code?: string; status?: number; message?: string } | null | undefined;

/**
 * Turns a Supabase auth error into something a student can act on.
 * Nothing here ever says whether an email has an account.
 */
export function authErrorMessage(error: AuthLike): string {
  const e = c.errors;
  switch (error?.code) {
    case "weak_password":
      return e.weakPassword(MIN_PASSWORD_LENGTH);
    case "invalid_credentials":
      return e.invalidLogin;
    case "email_not_confirmed":
      return e.notConfirmed;
    case "email_address_invalid":
    case "validation_failed":
      return e.invalidEmail;
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return e.rateLimit;
    case "otp_expired":
      return e.badCode;
    case "same_password":
      return e.samePassword;
  }
  if (error?.status === 429) return e.rateLimit;
  // A server-side failure (for example, the email couldn't be sent). Says nothing about the account.
  if (error?.status && error.status >= 500) return e.sendFailed;
  return e.generic;
}
