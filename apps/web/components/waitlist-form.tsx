import { landing } from "@campus/shared/landing-copy";
import { WAITLIST_YEARS, waitlistEndpoint } from "@campus/shared/waitlist";
import { LEGAL, SUPABASE_URL, TURNSTILE_SITE_KEY } from "@/lib/site";
import { HeartIcon } from "./icons";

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
      fixTitle: f.fixTitle,
      consentNeeded: f.consentNeeded,
      emailNeeded: f.emailNeeded,
      schoolNeeded: f.schoolNeeded,
      yearNeeded: f.yearNeeded,
      sentLabel: f.sentLabel,
    },
    // Shown if the list of schools can't be fetched: the form still works for the first campus.
    fallbackSchools: [{ slug: "nile", short_name: "Nile", status: "live" }],
    confirm: landing.confirm,
    unsubscribe: landing.unsubscribe,
  }).replace(/</g, "\\u003c");
  return <script type="application/json" id="waitlist-copy" dangerouslySetInnerHTML={{ __html: json }} />;
}

// A text field with a floating label: the label sits in the box and lifts (transform only) when there is something to
// say or the field has focus. The `placeholder=" "` is what lets CSS tell "empty" from "filled".
const ctrl =
  "peer h-14 w-full rounded-2xl bg-cream px-4 pt-5 pb-1.5 text-base text-ink ring-2 ring-outline placeholder-transparent outline-none focus:ring-indigo aria-[invalid=true]:ring-coral-deep";
const lift =
  "pointer-events-none absolute top-4 left-4 origin-left text-base font-semibold text-muted transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] peer-focus:-translate-y-3 peer-focus:scale-75 peer-focus:text-indigo peer-[:not(:placeholder-shown)]:-translate-y-3 peer-[:not(:placeholder-shown)]:scale-75 peer-[:not(:placeholder-shown)]:text-indigo";
const liftSelect =
  "pointer-events-none absolute top-4 left-4 origin-left text-base font-semibold text-muted transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] peer-focus:-translate-y-3 peer-focus:scale-75 peer-focus:text-indigo peer-valid:-translate-y-3 peer-valid:scale-75 peer-valid:text-indigo";
const fieldError = "min-h-0 px-1 text-xs font-semibold text-coral-text";

/**
 * The waitlist form, as plain HTML. public/waitlist.js adds the behaviour (checks on blur, the bot check, sending, the
 * answer, the success moment). Fields are only what we need: email, year, school and the 18+ tick (plus a hidden
 * trap field for bots). The button stays off until the tick. Without JavaScript the page still reads; only the form needs it.
 */
export function WaitlistForm() {
  return (
    <div data-wl-card className="relative rounded-3xl bg-card shadow-lifted">
      <form
        data-waitlist-form
        data-endpoint={SUPABASE_URL ? waitlistEndpoint(SUPABASE_URL) : ""}
        data-sitekey={TURNSTILE_SITE_KEY}
        noValidate
        className="flex flex-col gap-4 p-5 sm:p-6"
      >
        <div data-summary role="alert" aria-live="assertive" hidden className="rounded-2xl bg-coral-tint px-4 py-3 text-sm font-semibold text-ink-fixed" />

        <div className="flex flex-col gap-1">
          <div className="relative">
            <input id="wl-email" name="email" type="email" inputMode="email" autoComplete="email" required maxLength={254} placeholder=" " aria-describedby="wl-email-err" className={ctrl} />
            <label htmlFor="wl-email" className={lift}>
              {f.email}
            </label>
          </div>
          <p id="wl-email-err" data-field-error="email" hidden className={fieldError} />
        </div>

        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-xs font-bold text-indigo">{f.year}</legend>
          <div data-seg className="seg relative grid grid-cols-3 gap-1.5 rounded-2xl bg-sunk p-1.5 sm:grid-cols-6">
            <span data-seg-pill aria-hidden className="seg-pill" />
            {WAITLIST_YEARS.map((y, i) => (
              <label key={y.value} className="seg-opt relative z-10 block cursor-pointer">
                <input type="radio" name="year" value={y.value} required={i === 0} aria-describedby="wl-year-err" className="peer sr-only" />
                <span className="flex min-h-11 items-center justify-center rounded-xl px-2 text-sm font-bold text-indigo peer-checked:bg-sunny peer-checked:text-ink-fixed peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-indigo">
                  {y.value}
                  <span className="sr-only"> ({y.label})</span>
                </span>
              </label>
            ))}
          </div>
          <p id="wl-year-err" data-field-error="year" hidden className={fieldError} />
        </fieldset>

        <div className="flex flex-col gap-1">
          <div className="relative">
            <select id="wl-school" name="school" required defaultValue="" aria-describedby="wl-school-err" className={`${ctrl} appearance-none pr-10`}>
              <option value="" />
              <option value="other">{f.schoolOther}</option>
            </select>
            <label htmlFor="wl-school" className={liftSelect}>
              {f.school}
            </label>
            <span aria-hidden className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-indigo">
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </span>
          </div>
          <p id="wl-school-err" data-field-error="school" hidden className={fieldError} />
        </div>
        <div data-school-other hidden className="flex flex-col gap-1">
          <div className="relative">
            <input id="wl-school-other" name="schoolOther" type="text" maxLength={80} autoComplete="off" placeholder=" " aria-describedby="wl-other-err" className={ctrl} />
            <label htmlFor="wl-school-other" className={lift}>
              {f.schoolOtherLabel}
            </label>
          </div>
          <p id="wl-other-err" data-field-error="schoolOther" hidden className={fieldError} />
        </div>

        {/* A trap for bots: invisible and unreachable for people. If it has anything in it, the sign-up is quietly dropped. */}
        <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            Website
            <input type="text" name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        <div className="flex flex-col gap-1">
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-ink">
            <input
              type="checkbox"
              name="is18"
              aria-describedby="wl-consent-err"
              className="peer mt-0.5 grid size-6 shrink-0 cursor-pointer appearance-none place-content-center rounded-lg bg-cream ring-2 ring-outline transition-colors checked:bg-indigo checked:ring-indigo focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-indigo aria-[invalid=true]:ring-coral-deep before:size-3 before:scale-0 before:bg-cream before:transition-transform before:duration-200 before:content-[''] before:[clip-path:polygon(14%_44%,0_65%,50%_100%,100%_16%,80%_0%,43%_62%)] checked:before:scale-100"
            />
            <span>{f.consent}</span>
          </label>
          <p id="wl-consent-err" data-field-error="is18" hidden className={`${fieldError} ml-9`} />
          <a href={LEGAL.privacy} className="ml-9 inline-flex min-h-11 items-center self-start text-xs font-bold text-coral-text underline underline-offset-4">
            {f.privacy}
          </a>
        </div>

        <div data-turnstile />

        <button
          type="submit"
          data-submit
          disabled
          className="font-display relative flex h-14 w-full items-center justify-center gap-3 rounded-[20px] bg-coral px-6 text-lg font-semibold text-ink-fixed shadow-chunky-coral transition-transform active:translate-y-1 disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none disabled:active:translate-y-0"
        >
          <span data-spinner aria-hidden hidden className="spinner" />
          <span data-label>{f.submit}</span>
        </button>
        <p className="text-center text-xs text-muted">{f.note}</p>
        <noscript>
          <p className="text-center text-xs font-semibold text-coral-text">Please turn on JavaScript to join the waitlist.</p>
        </noscript>
      </form>

      <div data-waitlist-success role="status" tabIndex={-1} hidden className="relative flex flex-col items-start gap-3 p-6 outline-none sm:p-7">
        <span data-success-mark className="flex size-14 items-center justify-center rounded-2xl bg-coral-tint text-coral">
          <HeartIcon className="size-8" />
        </span>
        <p data-success-title className="font-display text-2xl leading-tight font-bold text-indigo">
          {f.success}
        </p>
        <p data-success-hint className="text-sm text-muted">
          {f.successHint}
        </p>
        <div data-confetti aria-hidden className="pointer-events-none absolute top-10 left-10 size-0" />
      </div>
    </div>
  );
}
