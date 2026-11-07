"use client";

import {
  FIRST_NAME_MAX_LENGTH,
  copy,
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
  onChange,
}: {
  draft: MyProfile;
  catalog: OnboardingCatalog;
  birthDateLocked: boolean;
  /** The oldest age allowed (an admin setting). */
  maxAge?: number;
  onChange: (patch: Partial<MyProfile>) => void;
}) {
  // The date picker can't go past either limit; typing a date by hand still gets a calm message.
  const problem = birthDateLocked ? null : birthDateProblem(draft.birthDate, maxAge);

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

      <Field label={c.year} htmlFor="year">
        <select
          id="year"
          value={draft.yearLevel ?? ""}
          onChange={(e) => onChange({ yearLevel: (e.target.value || null) as YearLevel | null })}
          className={inputClass}
        >
          <option value="">{c.yearPlaceholder}</option>
          {YEARS.map((y) => (
            <option key={y} value={y}>
              {yearLabels[y]}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}
