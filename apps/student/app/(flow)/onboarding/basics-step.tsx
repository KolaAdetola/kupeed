"use client";

import {
  FIRST_NAME_MAX_LENGTH,
  closedLevels,
  copy,
  listLevels,
  genderLabels,
  DEFAULT_MAX_AGE,
  birthDateProblem,
  earliestBirthDate,
  latestAdultBirthDate,
  showMeLabels,
  yearLabels,
  type Gender,
  type MyProfile,
  type OnboardingCatalog,
  type YearLevel,
} from "@campus/shared";
import { Chip, ChoiceGroup, Field, StepHeading, inputClass } from "./fields";

const c = copy.onboarding.basics;
const GENDERS = Object.keys(genderLabels) as Gender[];
const YEARS = Object.keys(yearLabels) as YearLevel[];

export function BasicsStep({
  draft,
  catalog,
  birthDateLocked,
  maxAge = DEFAULT_MAX_AGE,
  yearLocked = false,
  allowedYears,
  onNotify,
  notified = false,
  onChange,
}: {
  draft: MyProfile;
  catalog: OnboardingCatalog;
  birthDateLocked: boolean;
  /** The oldest age allowed (an admin setting). */
  maxAge?: number;
  /** The year level can't be edited here (Edit profile): it's locked after setup. */
  yearLocked?: boolean;
  /** The year levels that are open right now. Left out, every level is shown as open. */
  allowedYears?: YearLevel[];
  /** "Notify me when it opens" for a level that's closed (onboarding only). */
  onNotify?: () => void;
  notified?: boolean;
  onChange: (patch: Partial<MyProfile>) => void;
}) {
  // The date picker can't go past either limit; typing a date by hand still gets a calm message.
  const problem = birthDateLocked ? null : birthDateProblem(draft.birthDate, maxAge);

  const closed = allowedYears ? closedLevels(allowedYears) : [];

  function toggleShowMe(g: Gender) {
    const next = draft.showMe.includes(g) ? draft.showMe.filter((x) => x !== g) : [...draft.showMe, g];
    onChange({ showMe: next });
  }

  return (
    <div className="flex flex-col gap-6">
      <StepHeading title={c.title} body={c.body} />

      <Field label={c.firstName} htmlFor="first-name">
        <input
          id="first-name"
          autoComplete="given-name"
          maxLength={FIRST_NAME_MAX_LENGTH}
          value={draft.firstName}
          onChange={(e) => onChange({ firstName: e.target.value })}
          className={inputClass}
        />
      </Field>

      <Field label={c.birthday} htmlFor="birthday" hint={birthDateLocked ? c.birthdayLocked : c.birthdayNote}>
        <input
          id="birthday"
          type="date"
          autoComplete="bday"
          max={latestAdultBirthDate()}
          min={earliestBirthDate(maxAge)}
          disabled={birthDateLocked}
          value={draft.birthDate}
          onChange={(e) => onChange({ birthDate: e.target.value })}
          aria-invalid={problem !== null}
          className={inputClass}
        />
        {problem && (
          <p role="alert" className="text-sm font-semibold text-coral-text">
            {problem === "under" ? c.underage : c.tooOld}
          </p>
        )}
      </Field>

      <ChoiceGroup legend={c.gender}>
        {GENDERS.map((g) => (
          <Chip key={g} selected={draft.gender === g} onClick={() => onChange({ gender: g })}>
            {genderLabels[g]}
          </Chip>
        ))}
      </ChoiceGroup>

      <ChoiceGroup legend={c.showMe}>
        {GENDERS.map((g) => (
          <Chip key={g} selected={draft.showMe.includes(g)} onClick={() => toggleShowMe(g)}>
            {showMeLabels[g]}
          </Chip>
        ))}
      </ChoiceGroup>

      <Field label={c.course} htmlFor="course">
        <select
          id="course"
          value={draft.courseId ?? ""}
          onChange={(e) => onChange({ courseId: e.target.value || null })}
          className={inputClass}
        >
          <option value="">{c.coursePlaceholder}</option>
          {catalog.courses.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </Field>

      <Field label={c.year} htmlFor="year" hint={yearLocked ? c.yearLocked : undefined}>
        <select
          id="year"
          disabled={yearLocked}
          value={draft.yearLevel ?? ""}
          onChange={(e) => onChange({ yearLevel: (e.target.value || null) as YearLevel | null })}
          className={inputClass}
        >
          <option value="">{c.yearPlaceholder}</option>
          {YEARS.map((y) => {
            const isClosed = closed.includes(y);
            return (
              <option key={y} value={y} disabled={isClosed}>
                {isClosed ? c.yearClosedOption(yearLabels[y]) : yearLabels[y]}
              </option>
            );
          })}
        </select>
        {!yearLocked && closed.length > 0 && (
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm text-muted">{c.yearOpensLater(listLevels(closed))}</p>
            {onNotify && (
              <button type="button" onClick={onNotify} disabled={notified} className="min-h-11 text-sm font-bold text-coral-text underline underline-offset-4 disabled:no-underline">
                {notified ? copy.yearGate.notified : copy.yearGate.notify}
              </button>
            )}
          </div>
        )}
      </Field>
    </div>
  );
}
