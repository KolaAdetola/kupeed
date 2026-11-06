import {
  FIRST_NAME_MAX_LENGTH,
  MAX_INTERESTS,
  MIN_PHOTOS,
  MIN_PROMPTS,
  latestAdultBirthDate,
  type MyProfile,
} from "@campus/shared";

/** Step order. The indexes are used by the flow and by the server's "missing" keys. */
export const STEP_COUNT = 6;

/** Which step fixes each key that complete_onboarding() can report as missing. */
export const STEP_FOR_MISSING: Record<string, number> = {
  photos: 0,
  first_name: 1,
  birth_date: 1,
  gender: 1,
  show_me: 1,
  course: 1,
  year_level: 1,
  intent: 2,
  interests: 3,
  prompts: 4,
};

export function answeredPrompts(d: MyProfile) {
  return d.prompts.filter((p) => p.questionId > 0 && p.answer.trim().length > 0);
}

/** Mirrors the server's rules so the button state matches. The server still has the last word. */
export function isStepComplete(step: number, d: MyProfile): boolean {
  switch (step) {
    case 0:
      return d.photos.length >= MIN_PHOTOS;
    case 1: {
      const name = d.firstName.trim();
      return (
        name.length >= 1 &&
        name.length <= FIRST_NAME_MAX_LENGTH &&
        Boolean(d.birthDate) &&
        d.birthDate <= latestAdultBirthDate() &&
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
    default:
      return true;
  }
}

export function firstIncompleteStep(d: MyProfile): number {
  for (let i = 0; i < STEP_COUNT; i++) if (!isStepComplete(i, d)) return i;
  return STEP_COUNT - 1;
}
