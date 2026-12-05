import type { Metadata } from "next";
import Link from "next/link";
import { landing } from "@campus/shared/landing-copy";
import { waitlistEndpoint } from "@campus/shared/waitlist";
import { Logo } from "@/components/logo";
import { buildMetadata } from "@/lib/seo";
import { SUPABASE_URL, TURNSTILE_SITE_KEY } from "@/lib/site";

const a = landing.ambassador;
const f = a.fields;

export const metadata: Metadata = buildMetadata({
  title: a.meta.title,
  description: a.meta.description,
  path: "/ambassadors",
});

/** The wording the browser script needs, as JSON the page is built with (never executed). */
function CopyJson() {
  const json = JSON.stringify({ submitting: a.submitting, errors: a.errors, submit: a.submit }).replace(/</g, "\\u003c");
  return <script type="application/json" id="ambassador-copy" dangerouslySetInnerHTML={{ __html: json }} />;
}

const field = "h-12 w-full rounded-2xl bg-cream px-4 text-base text-ink ring-2 ring-outline placeholder:text-muted focus:ring-indigo";
const area = "w-full rounded-2xl bg-cream px-4 py-3 text-base text-ink ring-2 ring-outline placeholder:text-muted focus:ring-indigo";
const label = "text-xs font-bold text-indigo";
const hint = "text-xs text-muted";

function Field({ id, name, text, hintText, required, type = "text", max = 120, placeholder }: { id: string; name: string; text: string; hintText?: string; required?: boolean; type?: string; max?: number; placeholder?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={label}>
        {text}
        {required && <span aria-hidden> *</span>}
      </label>
      <input id={id} name={name} type={type} required={required} maxLength={max} placeholder={placeholder} autoComplete="off" className={field} />
      {hintText && <span className={hint}>{hintText}</span>}
    </div>
  );
}

function Area({ id, name, text, hintText, rows = 4, max = 4000 }: { id: string; name: string; text: string; hintText?: string; rows?: number; max?: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={label}>
        {text}
      </label>
      <textarea id={id} name={name} rows={rows} maxLength={max} className={area} />
      {hintText && <span className={hint}>{hintText}</span>}
    </div>
  );
}

export default function AmbassadorsPage() {
  const h2 = "font-display text-xl font-bold text-indigo";
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-8 px-5 py-10">
      <Logo />
      <header className="flex flex-col gap-3">
        <h1 className="font-display text-3xl leading-tight font-bold text-indigo sm:text-4xl">{a.title}</h1>
        <p className="text-muted">{a.intro}</p>
      </header>

      <form
        data-ambassador-form
        data-endpoint={SUPABASE_URL ? waitlistEndpoint(SUPABASE_URL) : ""}
        data-sitekey={TURNSTILE_SITE_KEY}
        noValidate
        className="flex flex-col gap-6 rounded-3xl bg-card p-5 shadow-lifted sm:p-6"
      >
        <fieldset className="flex flex-col gap-4">
          <legend className={`${h2} mb-1`}>{a.sections.you}</legend>
          <Field id="am-name" name="contact_name" text={f.name} required max={80} />
          <Field id="am-email" name="contact_email" text={f.email} required type="email" max={254} />
          <Field id="am-phone" name="contact_phone" text={f.phone} max={20} />
        </fieldset>

        <fieldset className="flex flex-col gap-4">
          <legend className={`${h2} mb-1`}>{a.sections.school}</legend>
          <Field id="am-school" name="school_name" text={f.school} required max={120} />
          <Field id="am-short" name="short_name" text={f.short} hintText={f.shortHint} required max={30} />
          <Field id="am-city" name="city" text={f.city} max={60} />
          <Area id="am-domains" name="email_domains" text={f.domains} hintText={f.domainsHint} rows={2} max={400} />
        </fieldset>

        <fieldset className="flex flex-col gap-4">
          <legend className={`${h2} mb-1`}>{a.sections.lists}</legend>
          <Area id="am-halls" name="halls" text={f.halls} hintText={f.hallsHint} rows={4} max={6000} />
          <Area id="am-courses" name="courses" text={f.courses} hintText={f.coursesHint} rows={5} max={30000} />
        </fieldset>

        <fieldset className="flex flex-col gap-4">
          <legend className={`${h2} mb-1`}>{a.sections.look}</legend>
          <Field id="am-security" name="security_phone" text={f.security} max={20} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="am-primary" name="primary_color" text={f.primary} hintText={f.colorHint} max={7} placeholder="#1a2b3c" />
            <Field id="am-accent" name="accent_color" text={f.accent} hintText={f.colorHint} max={7} placeholder="#ff6b6b" />
          </div>
          <Field id="am-logo" name="logo_url" text={f.logo} hintText={f.logoHint} type="url" max={260} placeholder="https://" />
        </fieldset>

        <fieldset className="flex flex-col gap-4">
          <legend className={`${h2} mb-1`}>{a.sections.more}</legend>
          <Area id="am-spots" name="spot_ideas" text={f.spots} rows={3} max={1000} />
          <Area id="am-notes" name="notes" text={f.notes} rows={3} max={1000} />
        </fieldset>

        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-ink">
          <input type="checkbox" name="consent" className="mt-0.5 size-6 shrink-0 accent-indigo" />
          <span>{a.consent}</span>
        </label>
        <p className="text-xs text-muted">{a.privacy}</p>

        <div data-turnstile />
        <p data-error role="alert" hidden className="rounded-2xl bg-coral-tint px-4 py-3 text-sm font-semibold text-ink-fixed" />
        <button
          type="submit"
          className="font-display h-14 w-full rounded-[20px] bg-coral px-6 text-lg font-semibold text-ink-fixed shadow-chunky-coral transition-transform active:translate-y-1 disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none"
        >
          {a.submit}
        </button>
        <noscript>
          <p className="text-center text-xs font-semibold text-coral-text">Please turn on JavaScript to send the form.</p>
        </noscript>
      </form>

      <div data-ambassador-success role="status" tabIndex={-1} hidden className="rounded-3xl bg-card p-6 shadow-lifted outline-none">
        <p className="font-display text-2xl leading-tight font-bold text-indigo">{a.success}</p>
        <p className="mt-2 text-sm text-muted">{a.successHint}</p>
      </div>

      <Link href="/" className="inline-flex min-h-11 items-center self-start font-bold text-coral-text underline underline-offset-4">
        {a.back}
      </Link>
      <CopyJson />
      <script src="/ambassador.js" defer />
    </main>
  );
}
