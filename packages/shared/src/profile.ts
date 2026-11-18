import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';
import { setMyYearLevel } from './year';
import { BUCKETS, compressImage, ownedPath } from './storage';
import type { CroppedUpload } from './photo-crop';
import { DEFAULT_BANNER, type Banner, type Gender, type Intent, type YearLevel } from './types';

/**
 * A student's OWN profile data, used by the onboarding screens.
 * These are direct reads and writes on the student's own rows, which row-level
 * security and column grants allow. Anyone else's profile goes through the
 * RPCs in rpc.ts, never through here.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

export const MAX_PHOTOS = 6;
export const MIN_PHOTOS = 2;
export const MAX_INTERESTS = 8;
export const MIN_PROMPTS = 2;
export const MAX_PROMPTS = 3;
export const PROMPT_MAX_LENGTH = 200;
export const FIRST_NAME_MAX_LENGTH = 40;

export interface MyPhoto {
  id: string;
  path: string;
  thumb: string | null;
  position: number;
  /** Taken down by the safety team (status 'rejected'): shown to its owner marked as removed, never counted. */
  removed?: boolean;
}

/** The photos that count: everything except ones the safety team removed. */
export const countedPhotos = (photos: MyPhoto[]) => photos.filter((p) => !p.removed);

export interface MyPrompt {
  position: number;
  questionId: number;
  answer: string;
}

export interface MyProfile {
  userId: string;
  campusId: string | null;
  completed: boolean;
  firstName: string;
  birthDate: string;
  gender: Gender | null;
  courseId: string | null;
  yearLevel: YearLevel | null;
  hallId: string | null;
  showHall: boolean;
  showYear: boolean;
  /** user_settings.show_age: "Show my age on my profile" (on by default). */
  showAge: boolean;
  intent: Intent | null;
  /** Their @handle without the @, as typed so far during setup (null until chosen). */
  handle: string | null;
  banner: Banner;
  photos: MyPhoto[];
  interestIds: number[];
  prompts: MyPrompt[];
}

export interface OnboardingCatalog {
  courses: { id: string; name: string; faculty: string | null }[];
  halls: { id: string; name: string }[];
  /** Active tags only, in admin order. Archived tags a student still has aren't here, so saving drops them. */
  interests: { id: number; slug: string; label: string; category: string | null; emoji?: string | null; category_id?: number | null }[];
  /** The picker's groups, in admin order (empty before migration 20261205000000_interest_tags_admin.sql). */
  categories: { id: number; label: string }[];
  questions: { id: number; text: string }[];
}

function fail(error: { message: string; code?: string; hint?: string | null } | null): void {
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
}

/** The minimum age is fixed. The maximum is a setting admins can change; this is the starting value. */
export const MIN_AGE = 18;
export const DEFAULT_MAX_AGE = 35;

const pad2 = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** Age in whole years on `now`, from a YYYY-MM-DD birth date (no time zones involved). */
export function ageOn(birthDate: string, now = new Date()): number {
  const [y, m, d] = birthDate.split('-').map(Number);
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age -= 1;
  return age;
}

/** The earliest birth date that is still `maxAge` or younger today (someone whose next birthday is tomorrow). */
export function earliestBirthDate(maxAge = DEFAULT_MAX_AGE, now = new Date()): string {
  return ymd(new Date(now.getFullYear() - (maxAge + 1), now.getMonth(), now.getDate() + 1));
}

/** What's wrong with a birth date, if anything. The database trigger is the real check; this just gives the message early. */
export function birthDateProblem(birthDate: string, maxAge = DEFAULT_MAX_AGE, now = new Date()): 'under' | 'over' | null {
  if (!birthDate) return null;
  if (birthDate > latestAdultBirthDate(now)) return 'under';
  if (birthDate < earliestBirthDate(maxAge, now)) return 'over';
  return null;
}

/** Birth date that makes someone exactly 18 today, as YYYY-MM-DD. */
export function latestAdultBirthDate(now = new Date()): string {
  const d = new Date(now.getFullYear() - 18, now.getMonth(), now.getDate());
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ---- Load ---------------------------------------------------------------

export async function loadMyProfile(sb: Client): Promise<MyProfile> {
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) throw new RpcError('Please sign in again', '28000');
  const uid = auth.user.id;

  const [profile, priv, photos, interests, prompts, settings] = await Promise.all([
    sb
      .from('profiles')
      .select(
        'campus_id, first_name, gender, course_id, year_level, hall_id, show_hall, show_year, intent, handle, banner_kind, banner_value, onboarding_completed_at',
      )
      .eq('id', uid)
      .single(),
    sb.from('profile_private').select('birth_date').eq('user_id', uid).single(),
    sb
      .from('profile_photos')
      .select('id, storage_path, thumb_path, position, status')
      .eq('user_id', uid)
      .order('position'),
    sb.from('profile_interests').select('interest_id').eq('user_id', uid),
    sb.from('profile_prompts').select('position, question_id, answer').eq('user_id', uid).order('position'),
    // Before migration 20261204000000_show_age.sql the column doesn't exist: treat that as "shown", the old behaviour.
    sb.from('user_settings').select('show_age').eq('user_id', uid).maybeSingle(),
  ]);
  for (const r of [profile, priv, photos, interests, prompts]) fail(r.error);

  const p = profile.data!;
  return {
    userId: uid,
    campusId: p.campus_id,
    completed: Boolean(p.onboarding_completed_at),
    firstName: p.first_name ?? '',
    birthDate: priv.data?.birth_date ?? '',
    gender: p.gender,
    courseId: p.course_id,
    yearLevel: p.year_level,
    hallId: p.hall_id,
    showHall: p.show_hall,
    showYear: p.show_year,
    showAge: settings.error ? true : (settings.data as { show_age?: boolean } | null)?.show_age !== false,
    intent: p.intent,
    handle: p.handle ?? null,
    banner: p.banner_kind ? { kind: p.banner_kind, value: p.banner_value } : DEFAULT_BANNER,
    photos: (photos.data ?? []).map((x) => ({
      id: x.id,
      path: x.storage_path,
      thumb: x.thumb_path,
      position: x.position,
      removed: x.status === 'rejected',
    })),
    interestIds: (interests.data ?? []).map((x) => x.interest_id),
    prompts: (prompts.data ?? []).map((x) => ({
      position: x.position,
      questionId: x.question_id,
      answer: x.answer,
    })),
  };
}

export async function loadOnboardingCatalog(sb: Client, campusId: string | null): Promise<OnboardingCatalog> {
  const courses = campusId
    ? sb.from('courses').select('id, name, faculty').eq('campus_id', campusId).order('name')
    : Promise.resolve({ data: [], error: null });
  const halls = campusId
    ? sb.from('halls').select('id, name').eq('campus_id', campusId).order('name')
    : Promise.resolve({ data: [], error: null });

  const [c, h, i, q, cats] = await Promise.all([
    courses,
    halls,
    sb.from('interest_tags').select('id, slug, label, category, emoji, category_id').eq('status', 'active').order('sort_order'),
    sb.from('prompt_questions').select('id, text').eq('is_active', true).order('sort'),
    sb.from('interest_categories').select('id, label').order('sort_order'),
  ]);
  for (const r of [c, h, q]) fail(r.error);

  // Before the interest-tags migration the new columns don't exist: fall back to the old shape, ungrouped.
  let interests: OnboardingCatalog['interests'] = i.data ?? [];
  if (i.error) {
    const old = await sb.from('interest_tags').select('id, slug, label, category').eq('is_active', true).order('sort');
    fail(old.error);
    interests = old.data ?? [];
  }

  return {
    courses: c.data ?? [],
    halls: h.data ?? [],
    interests,
    categories: cats.error ? [] : (cats.data ?? []),
    questions: q.data ?? [],
  };
}

// ---- Save ---------------------------------------------------------------

export async function saveBasics(
  sb: Client,
  userId: string,
  v: {
    firstName: string;
    birthDate: string | null; // null = leave the stored birth date alone (locked after setup)
    gender: Gender;
    courseId: string;
    yearLevel: YearLevel | null; // null = leave it alone (the year is locked after setup)
  },
) {
  // Birth date first: the 18+ check lives in a database trigger.
  if (v.birthDate) {
    const { error } = await sb.from('profile_private').update({ birth_date: v.birthDate }).eq('user_id', userId);
    fail(error);
  }
  const { error } = await sb
    .from('profiles')
    .update({
      first_name: v.firstName.trim(),
      gender: v.gender,
      course_id: v.courseId,
    })
    .eq('id', userId);
  fail(error);
  // The year level isn't a column students can write: it goes through a function that refuses a closed
  // level and refuses once setup is done.
  if (v.yearLevel) await setMyYearLevel(sb, v.yearLevel);
}

export async function saveIntent(sb: Client, userId: string, intent: Intent) {
  const { error } = await sb.from('profiles').update({ intent }).eq('id', userId);
  fail(error);
}

export async function savePrivacy(
  sb: Client,
  userId: string,
  v: { hallId: string | null; showHall: boolean; showYear: boolean; showAge?: boolean },
) {
  const { error } = await sb
    .from('profiles')
    .update({ hall_id: v.hallId, show_hall: v.showHall, show_year: v.showYear })
    .eq('id', userId);
  fail(error);
  if (v.showAge !== undefined) {
    const { error: e } = await sb.from('user_settings').update({ show_age: v.showAge }).eq('user_id', userId);
    fail(e);
  }
}

/**
 * Adds and removes only what changed. Removing first keeps us under the 8-sticker limit.
 * Pass `available` (the catalog's active ids) and anything else in `next` (a tag an admin archived) is dropped here: a
 * student keeps an archived tag until they next save their interests.
 */
export async function saveInterests(sb: Client, userId: string, next: number[], available?: number[]) {
  if (available) {
    const ok = new Set(available);
    next = next.filter((id) => ok.has(id));
  }
  const { data, error } = await sb.from('profile_interests').select('interest_id').eq('user_id', userId);
  fail(error);
  const current = new Set((data ?? []).map((r) => r.interest_id as number));
  const wanted = new Set(next);

  const remove = [...current].filter((id) => !wanted.has(id));
  const add = [...wanted].filter((id) => !current.has(id));

  if (remove.length) {
    const { error: e } = await sb.from('profile_interests').delete().eq('user_id', userId).in('interest_id', remove);
    fail(e);
  }
  if (add.length) {
    const { error: e } = await sb
      .from('profile_interests')
      .insert(add.map((interest_id) => ({ user_id: userId, interest_id })));
    fail(e);
  }
}

/** Replaces all prompts. A question can only appear once, so rewriting beats juggling positions. */
export async function savePrompts(sb: Client, userId: string, prompts: MyPrompt[]) {
  const { error: del } = await sb.from('profile_prompts').delete().eq('user_id', userId);
  fail(del);
  if (!prompts.length) return;
  const { error } = await sb.from('profile_prompts').insert(
    prompts.map((p, i) => ({
      user_id: userId,
      position: i + 1,
      question_id: p.questionId,
      answer: p.answer.trim(),
    })),
  );
  fail(error);
}

// ---- Photos -------------------------------------------------------------

/** SHA-256 of the exact bytes we upload, as hex. Stored as profile_photos.content_hash so the same photo can't be added twice. */
export async function photoHash(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Thrown (hint 'duplicate_photo') when this student already has a photo with the same bytes. */
function duplicatePhoto() {
  return new RpcError('You’ve already added this photo.', '23505', 'duplicate_photo');
}

async function assertNotDuplicate(sb: Client, userId: string, hash: string, exceptId?: string) {
  let q = sb.from('profile_photos').select('id').eq('user_id', userId).eq('content_hash', hash);
  if (exceptId) q = q.neq('id', exceptId);
  const { data, error } = await q.limit(1);
  fail(error);
  if (data?.length) throw duplicatePhoto();
}

const isHashClash = (e: { code?: string; message?: string } | null) =>
  Boolean(e && e.code === '23505' && (e.message ?? '').includes('profile_photos_hash_uq'));

/** A picked file is compressed as before; an already-cropped photo (from the cropper) is used as it is. */
async function toUpload(input: File | CroppedUpload) {
  if (!(input instanceof Blob)) return { full: input.full, thumb: input.thumb ?? (await compressImage(input.full.blob, { maxEdge: 320, quality: 0.7 })) };
  return {
    full: await compressImage(input, { maxEdge: 1080, quality: 0.72 }),
    thumb: await compressImage(input, { maxEdge: 320, quality: 0.7 }),
  };
}

/**
 * Uploads a photo (full size + small square thumbnail) and records it. Normally the input is the cropped result of the
 * cropper; a plain File still works and is compressed as before. New photos are 'approved', the same as every other upload.
 */
export async function addPhoto(sb: Client, userId: string, input: File | CroppedUpload, position: number): Promise<MyPhoto> {
  const { full, thumb } = await toUpload(input);
  // Same bytes as a photo you already have: say so before uploading anything. The unique index is the real guard.
  const hash = await photoHash(full.blob);
  await assertNotDuplicate(sb, userId, hash);
  const path = ownedPath(userId, full.ext);
  const thumbPath = ownedPath(userId, thumb.ext);

  const bucket = sb.storage.from(BUCKETS.photos);
  const up1 = await bucket.upload(path, full.blob, { contentType: full.blob.type, upsert: false });
  fail(up1.error as { message: string } | null);
  const up2 = await bucket.upload(thumbPath, thumb.blob, { contentType: thumb.blob.type, upsert: false });
  if (up2.error) {
    await bucket.remove([path]);
    fail(up2.error as { message: string });
  }

  const { data, error } = await sb
    .from('profile_photos')
    .insert({
      user_id: userId,
      storage_path: path,
      thumb_path: thumbPath,
      position,
      width: full.width,
      height: full.height,
      content_hash: hash,
    })
    .select('id, storage_path, thumb_path, position')
    .single();
  if (error || !data) {
    await bucket.remove([path, thumbPath]);
    if (isHashClash(error)) throw duplicatePhoto();
    throw new RpcError(error?.message ?? 'Could not save the photo', error?.code, error?.hint ?? undefined);
  }
  return { id: data.id, path: data.storage_path, thumb: data.thumb_path, position: data.position };
}

/**
 * Replaces a photo with a re-cropped one: uploads the new files, points the same row (same position) at them, then deletes
 * the old files. The row keeps going through the same status rules as a new upload (the policy only lets a student write
 * 'approved' and never touches a rejected photo). If anything fails before the row is updated, the new files are removed.
 */
export async function replacePhoto(sb: Client, userId: string, photo: MyPhoto, input: CroppedUpload): Promise<MyPhoto> {
  const { full, thumb } = await toUpload(input);
  const hash = await photoHash(full.blob);
  await assertNotDuplicate(sb, userId, hash, photo.id);
  const path = ownedPath(userId, full.ext);
  const thumbPath = ownedPath(userId, thumb.ext);
  const bucket = sb.storage.from(BUCKETS.photos);
  const up1 = await bucket.upload(path, full.blob, { contentType: full.blob.type, upsert: false });
  fail(up1.error as { message: string } | null);
  const up2 = await bucket.upload(thumbPath, thumb.blob, { contentType: thumb.blob.type, upsert: false });
  if (up2.error) {
    await bucket.remove([path]);
    fail(up2.error as { message: string });
  }
  const { data, error } = await sb
    .from('profile_photos')
    .update({ storage_path: path, thumb_path: thumbPath, width: full.width, height: full.height, status: 'approved', content_hash: hash })
    .eq('id', photo.id)
    .select('id, storage_path, thumb_path, position')
    .single();
  if (error || !data) {
    await bucket.remove([path, thumbPath]);
    if (isHashClash(error)) throw duplicatePhoto();
    throw new RpcError(error?.message ?? 'Could not save the photo', error?.code, error?.hint ?? undefined);
  }
  // The row now points at the new files: the old ones can go.
  await bucket.remove([photo.path, ...(photo.thumb ? [photo.thumb] : [])]).catch(() => {});
  return { id: data.id, path: data.storage_path, thumb: data.thumb_path, position: data.position };
}

/**
 * Deletes a photo and closes the gap, so position 0 (the main photo, which the
 * feed uses for thumbnails) always exists. Updates run in ascending order so the
 * unique (user, position) constraint is never violated.
 */
export async function removePhoto(sb: Client, photo: MyPhoto, all: MyPhoto[]): Promise<MyPhoto[]> {
  const { error } = await sb.from('profile_photos').delete().eq('id', photo.id);
  fail(error);
  await sb.storage.from(BUCKETS.photos).remove([photo.path, ...(photo.thumb ? [photo.thumb] : [])]);

  const rest = all.filter((p) => p.id !== photo.id).sort((a, b) => a.position - b.position);
  const packed: MyPhoto[] = [];
  for (const [i, p] of rest.entries()) {
    if (p.position !== i) {
      const { error: e } = await sb.from('profile_photos').update({ position: i }).eq('id', p.id);
      fail(e);
    }
    packed.push({ ...p, position: i });
  }
  return packed;
}

// ---- Banner -------------------------------------------------------------

/** Saves a theme, or a photo that was already uploaded with uploadBannerPhoto(). */
export async function saveBanner(sb: Client, userId: string, banner: Banner) {
  const { error } = await sb
    .from('profiles')
    .update({ banner_kind: banner.kind, banner_value: banner.value })
    .eq('id', userId);
  fail(error);
}

/**
 * Compresses a photo on the phone (about 1080px, like profile photos) and uploads it to
 * profile-photos/{uid}/banner-{id}.webp. The database only accepts that exact shape for a banner.
 */
export async function uploadBannerPhoto(sb: Client, userId: string, input: File | CroppedUpload): Promise<string> {
  const img = input instanceof Blob ? await compressImage(input, { maxEdge: 1080, quality: 0.72 }) : input.full;
  const path = `${userId}/banner-${crypto.randomUUID()}.${img.ext}`;
  const { error } = await sb.storage
    .from(BUCKETS.photos)
    .upload(path, img.blob, { contentType: img.blob.type, upsert: false });
  fail(error as { message: string } | null);
  return path;
}

/** Best effort: tidy up a banner photo that's no longer used. */
export async function deleteBannerPhoto(sb: Client, path: string) {
  await sb.storage.from(BUCKETS.photos).remove([path]);
}
