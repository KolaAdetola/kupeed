import {
  FIRST_NAME_MAX_LENGTH,
  MAX_INTERESTS,
  MIN_PHOTOS,
  MIN_PROMPTS,
  DEFAULT_MAX_AGE,
  birthDateProblem,
  handleProblem,
  normalizeHandle,
  type MyProfile,
} from "@campus/shared";

/** Step order. The indexes are used by the flow and by the server's "missing" keys. */
export const STEP_COUNT = 7;

/** Which step fixes each key that complete_onboarding() can report as missing. */
export const STEP_FOR_MISSING: Record<string, number> = {
  photos: 0,
  first_name: 1,
  birth_date: 1,
  gender: 1,
  show_me: 1,
  course: 1,
  year_level: 1,
  year_level_closed: 1,
  intent: 2,
  interests: 3,
  prompts: 4,
};

export function answeredPrompts(d: MyProfile) {
  return d.prompts.filter((p) => p.questionId > 0 && p.answer.trim().length > 0);
}

/**
 * Mirrors the server's rules so the button state matches. The server still has the last word.
 * `birthLocked`: the birth date can't be edited here (Edit profile), so its age range isn't checked.
 */
export function isStepComplete(
  step: number,
  d: MyProfile,
  { maxAge = DEFAULT_MAX_AGE, birthLocked = false }: { maxAge?: number; birthLocked?: boolean } = {},
): boolean {
  switch (step) {
    case 0:
      return d.photos.length >= MIN_PHOTOS;
    case 1: {
      const name = d.firstName.trim();
      return (
        name.length >= 1 &&
        name.length <= FIRST_NAME_MAX_LENGTH &&
        Boolean(d.birthDate) &&
        (birthLocked || birthDateProblem(d.birthDate, maxAge) === null) &&
        d.gender !== null &&
        d.showMe.length > 0 &&
        d.courseId !== null &&
        d.yearLevel !== null
      );
    }
    case 2:
      return d.intent !== null;
    case 3:
      return d.interestIds.length >= 1 && d.interestIds.length <= MAX_INTERESTS;
    case 4:
      return answeredPrompts(d).length >= MIN_PROMPTS;
    case 6:
      return handleProblem(normalizeHandle(d.handle ?? "")) === null;
    default:
      return true;
  }
}

export function firstIncompleteStep(d: MyProfile, maxAge = DEFAULT_MAX_AGE): number {
  for (let i = 0; i < STEP_COUNT; i++) if (!isStepComplete(i, d, { maxAge })) return i;
  return STEP_COUNT - 1;
}
