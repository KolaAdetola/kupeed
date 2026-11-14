import { landing } from "@campus/shared/landing-copy";
import { WAITLIST_YEARS, waitlistEndpoint } from "@campus/shared/waitlist";
import { LEGAL, SUPABASE_URL, TURNSTILE_SITE_KEY } from "@/lib/site";

const f = landing.form;

/** The wording the browser script needs, as JSON the page is built with (never executed). `<` is escaped so it can't close the tag. */
export function CopyJson() {
  const json = JSON.stringify({
    submitting: f.submitting,
    errors: f.errors,
    form: {
      schoolPlaceholder: f.schoolPlaceholder,
      schoolSoon: f.schoolSoon,
      schoolOther: f.schoolOther,
      success: f.success,
      successHint: f.successHint,
      successSaved: f.successSaved,
      successSavedHint: f.successSavedHint,
    },
    // Shown if the list of schools can't be fetched: the form still works for the first campus.
    fallbackSchools: [{ slug: "nile", short_name: "Nile", status: "live" }],
    confirm: landing.confirm,
    unsubscribe: landing.unsubscribe,
  }).replace(/</g, "\\u003c");
  return <script type="application/json" id="waitlist-copy" dangerouslySetInnerHTML={{ __html: json }} />;
}

/**
 * The waitlist form, as plain HTML. public/waitlist.js adds the behaviour (bot check, sending, the answer), so this page
 * ships no framework JavaScript. Email, year and the 18+ tick are all it asks for. The button stays off until the tick.
 */
export function WaitlistForm() {
  const field = "h-12 w-full rounded-2xl bg-cream px-4 text-base text-ink ring-2 ring-outline placeholder:text-muted focus:ring-indigo";
  return (
    <>
      <form
        data-waitlist-form
        data-endpoint={SUPABASE_URL ? waitlistEndpoint(SUPABASE_URL) : ""}
        data-sitekey={TURNSTILE_SITE_KEY}
        noValidate
        className="flex flex-col gap-4 rounded-3xl bg-card p-5 shadow-lifted sm:p-6"
      >
        <div className="grid gap-4 sm:grid-cols-[1fr_11.5rem]">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="wl-email" className="text-xs font-bold text-indigo">
              {f.email}
            </label>
            <input
              id="wl-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              maxLength={254}
              placeholder={f.emailPlaceholder}
              aria-describedby="wl-error"
              className={field}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="wl-year" className="text-xs font-bold text-indigo">
              {f.year}
            </label>
            <select id="wl-year" name="year" required defaultValue="" className={field}>
              <option value="">{f.yearPlaceholder}</option>
              {WAITLIST_YEARS.map((y) => (
                <option key={y.value} value={y.value}>
                  {y.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="wl-school" className="text-xs font-bold text-indigo">
            {f.school}
          </label>
          <select id="wl-school" name="school" required defaultValue="" className={field}>
            <option value="">{f.schoolPlaceholder}</option>
            <option value="other">{f.schoolOther}</option>
          </select>
        </div>
        <div data-school-other hidden className="flex flex-col gap-1.5">
          <label htmlFor="wl-school-other" className="text-xs font-bold text-indigo">
            {f.schoolOtherLabel}
          </label>
          <input id="wl-school-other" name="schoolOther" type="text" maxLength={80} autoComplete="off" placeholder={f.schoolOtherPlaceholder} className={field} />
        </div>

        <div className="flex flex-col gap-1">
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-ink">
            <input type="checkbox" name="is18" className="mt-0.5 size-6 shrink-0 accent-indigo" />
            <span>{f.consent}</span>
          </label>
          <a href={LEGAL.privacy} className="ml-9 inline-flex min-h-11 items-center self-start text-xs font-bold text-coral-text underline underline-offset-4">
            {f.privacy}
          </a>
        </div>

        <div data-turnstile />

        <p id="wl-error" data-error role="alert" hidden className="rounded-2xl bg-coral-tint px-4 py-3 text-sm font-semibold text-ink-fixed" />

        <button
          type="submit"
          disabled
          className="font-display h-14 w-full rounded-[20px] bg-coral px-6 text-lg font-semibold text-ink-fixed shadow-chunky-coral transition-transform active:translate-y-1 disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none disabled:active:translate-y-0"
        >
          {f.submit}
        </button>
        <p className="text-center text-xs text-muted">{f.note}</p>
        <noscript>
          <p className="text-center text-xs font-semibold text-coral-text">Please turn on JavaScript to join the waitlist.</p>
        </noscript>
      </form>

      <div data-waitlist-success role="status" tabIndex={-1} hidden className="rounded-3xl bg-card p-6 shadow-lifted outline-none">
        <p data-success-title className="font-display text-2xl leading-tight font-bold text-indigo">{f.success}</p>
        <p data-success-hint className="mt-2 text-sm text-muted">{f.successHint}</p>
      </div>
    </>
  );
}
