import type { SupabaseClient } from "@supabase/supabase-js";
import { adminCopy, adminListCampuses, adminSearchUsers, adminUpdateCampus, type CampusSettings, type Severity, type StaffRole } from "@campus/shared";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

function fail(error: { message: string; code?: string } | null) {
  if (error) throw new Error(error.message);
}

export const formatWhen = (iso: string) => new Date(iso).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });

// ---- Verification rules (app_settings) -------------------------------------------

/** Only the keys the database functions actually read, with sensible limits. */
export const RULES = [
  { key: "verification_sla_hours", min: 1, max: 168, fallback: 24 },
  { key: "id_image_retention_days", min: 1, max: 30, fallback: 7 },
  { key: "max_age", min: 19, max: 99, fallback: 35 },
  { key: "match_expiry_days", min: 1, max: 30, fallback: 7 },
  { key: "suggestions_per_batch", min: 1, max: 10, fallback: 5 },
  { key: "batch_refill_hours", min: 1, max: 24, fallback: 4 },
  { key: "max_batches_per_day", min: 1, max: 10, fallback: 4 },
] as const;
export type RuleKey = (typeof RULES)[number]["key"];

export async function loadRules(sb: Client): Promise<Record<RuleKey, number>> {
  const { data, error } = await sb.from("app_settings").select("key, value").in("key", RULES.map((r) => r.key));
  fail(error);
  const stored = new Map((data ?? []).map((r: { key: string; value: unknown }) => [r.key, Number(r.value)]));
  return Object.fromEntries(RULES.map((r) => [r.key, stored.get(r.key) ?? r.fallback])) as Record<RuleKey, number>;
}

export async function saveRule(sb: Client, key: RuleKey, value: number, staffId: string) {
  const { error } = await sb
    .from("app_settings")
    .upsert({ key, value, updated_by: staffId, updated_at: new Date().toISOString() }, { onConflict: "key" });
  fail(error);
}

/** The optional cap on active matches: null = no limit (the default), or 1-50. The database guards the range. */
export async function loadMatchCap(sb: Client): Promise<number | null> {
  const { data, error } = await sb.from("app_settings").select("value").eq("key", "max_active_matches").maybeSingle();
  fail(error);
  return typeof data?.value === "number" ? data.value : null;
}

export async function saveMatchCap(sb: Client, value: number | null, staffId: string) {
  const { error } = await sb
    .from("app_settings")
    .upsert({ key: "max_active_matches", value, updated_by: staffId, updated_at: new Date().toISOString() }, { onConflict: "key" });
  fail(error);
}

/** "Require a photo to browse": on by default (require_photo_to_browse). */
export async function loadPhotoGate(sb: Client): Promise<boolean> {
  const { data, error } = await sb.from("app_settings").select("value").eq("key", "require_photo_to_browse").maybeSingle();
  fail(error);
  return data?.value !== false;
}

export async function savePhotoGate(sb: Client, value: boolean, staffId: string) {
  const { error } = await sb
    .from("app_settings")
    .upsert({ key: "require_photo_to_browse", value, updated_by: staffId, updated_at: new Date().toISOString() }, { onConflict: "key" });
  fail(error);
}

/** "Require a student ID for everyone": off by default. A true/false setting, so it isn't one of the numbers above. */
export async function loadIdRequired(sb: Client): Promise<boolean> {
  const { data, error } = await sb.from("app_settings").select("value").eq("key", "require_id_verification").maybeSingle();
  fail(error);
  return data?.value === true;
}

export async function saveIdRequired(sb: Client, value: boolean, staffId: string) {
  const { error } = await sb
    .from("app_settings")
    .upsert({ key: "require_id_verification", value, updated_by: staffId, updated_at: new Date().toISOString() }, { onConflict: "key" });
  fail(error);
}

// ---- Who can join (year levels) ----------------------------------------------------

export type YearOverview = { allowed: string[]; counts: Record<string, number>; waitlist: number };

/** Staff-only function: which levels are open, how many students are at each, and how many asked to be told. */
export async function loadYearOverview(sb: Client, campusId: string): Promise<YearOverview> {
  const { data, error } = await sb.rpc("admin_year_overview", { p_campus: campusId });
  fail(error);
  return data as YearOverview;
}

export type YearSettings = { advanceDate: string; restrictedFlag: boolean };

export async function loadYearSettings(sb: Client): Promise<YearSettings> {
  const { data, error } = await sb
    .from("app_settings")
    .select("key, value")
    .in("key", ["year_advance_date", "require_id_for_restricted_levels"]);
  fail(error);
  const m = new Map((data ?? []).map((r: { key: string; value: unknown }) => [r.key, r.value]));
  return { advanceDate: String(m.get("year_advance_date") ?? ""), restrictedFlag: m.get("require_id_for_restricted_levels") === true };
}

/** Writes one setting. The database checks who is allowed and writes the audit log line for the allowed levels. */
export async function saveSetting(sb: Client, key: string, value: unknown, staffId: string) {
  const { error } = await sb
    .from("app_settings")
    .upsert({ key, value, updated_by: staffId, updated_at: new Date().toISOString() }, { onConflict: "key" });
  fail(error);
}

/** For the verification queue: which levels are closed, and whether to ask for the admission year on the ID. */
export async function loadYearRules(sb: Client): Promise<{ allowed: string[]; flagOn: boolean }> {
  const { data, error } = await sb
    .from("app_settings")
    .select("key, value")
    .in("key", ["allowed_year_levels", "require_id_for_restricted_levels"]);
  fail(error);
  const m = new Map((data ?? []).map((r: { key: string; value: unknown }) => [r.key, r.value]));
  const allowed = m.get("allowed_year_levels");
  return { allowed: Array.isArray(allowed) ? (allowed as string[]) : ["300L", "400L", "500L", "PG"], flagOn: m.get("require_id_for_restricted_levels") === true };
}

// ---- Meetup spots -------------------------------------------------------------------------

export type AdminSpot = { id: string; campus_id: string; name: string; description: string; tags: string[]; icon: string; sort: number; is_active: boolean; is_sponsored: boolean; deal: string | null };

/** Staff read every spot, active or not. Students only ever see the active ones. */
export async function loadSpots(sb: Client, campusId: string): Promise<AdminSpot[]> {
  const { data, error } = await sb.from("meetup_spots").select("id, campus_id, name, description, tags, icon, sort, is_active, is_sponsored, deal").eq("campus_id", campusId).order("sort").order("name");
  fail(error);
  return (data ?? []) as AdminSpot[];
}

export async function saveSpot(sb: Client, id: string, patch: Partial<Pick<AdminSpot, "name" | "description" | "tags" | "icon" | "is_active" | "is_sponsored" | "deal">>) {
  const { error } = await sb.from("meetup_spots").update(patch).eq("id", id);
  fail(error);
}

export async function addSpot(sb: Client, spot: { campus_id: string; name: string; description: string; tags: string[]; icon: string }, sort: number) {
  const { error } = await sb.from("meetup_spots").insert({ ...spot, sort });
  fail(error);
}

// ---- Campus tab (events, the first-social vote, security number) ------------------------------------

export type AdminEvent = {
  id: string; campus_id: string; title: string; description: string; venue: string; starts_at: string; ends_at: string | null;
  price_naira: number; capacity: number | null; stickers: string[]; status: "draft" | "published" | "cancelled";
};
export type AdminPoll = { id: string; campus_id: string; title: string; options: string[]; closes_at: string; is_active: boolean };
export type CampusCounts = { events: Record<string, number>; polls: Record<string, number[]> };

export async function loadCampusRow(sb: Client, campusId: string): Promise<{ id: string; name: string; security_phone: string | null } | null> {
  const { data, error } = await sb.from("campuses").select("id, name, security_phone").eq("id", campusId).maybeSingle();
  fail(error);
  return (data as { id: string; name: string; security_phone: string | null } | null) ?? null;
}
/** Through the campus function, so a campus representative can do it too (and the change is audited). */
export async function saveSecurityPhone(sb: Client, campusId: string, phone: string | null) {
  await adminUpdateCampus(sb, campusId, { security_phone: phone });
}
export async function loadEvents(sb: Client, campusId: string): Promise<AdminEvent[]> {
  const { data, error } = await sb
    .from("campus_events")
    .select("id, campus_id, title, description, venue, starts_at, ends_at, price_naira, capacity, stickers, status")
    .eq("campus_id", campusId)
    .order("starts_at", { ascending: false });
  fail(error);
  return (data ?? []) as AdminEvent[];
}
export async function addEvent(sb: Client, e: Omit<AdminEvent, "id">) {
  const { error } = await sb.from("campus_events").insert(e);
  fail(error);
}
export async function saveEvent(sb: Client, id: string, patch: Partial<Omit<AdminEvent, "id" | "campus_id">>) {
  const { error } = await sb.from("campus_events").update(patch).eq("id", id);
  fail(error);
}
export async function loadPolls(sb: Client, campusId: string): Promise<AdminPoll[]> {
  const { data, error } = await sb
    .from("social_polls")
    .select("id, campus_id, title, options, closes_at, is_active")
    .eq("campus_id", campusId)
    .order("created_at", { ascending: false })
    .limit(5);
  fail(error);
  return (data ?? []) as AdminPoll[];
}
export async function addPoll(sb: Client, p: Omit<AdminPoll, "id">) {
  const { error } = await sb.from("social_polls").insert(p);
  fail(error);
}
export async function savePoll(sb: Client, id: string, patch: Partial<Pick<AdminPoll, "is_active">>) {
  const { error } = await sb.from("social_polls").update(patch).eq("id", id);
  fail(error);
}
/** Headcounts only. Nobody, staff included, can see who RSVPed or how anyone voted. */
export async function loadCampusCounts(sb: Client, campusId: string): Promise<CampusCounts> {
  const { data, error } = await sb.rpc("admin_campus_counts", { p_campus: campusId });
  fail(error);
  return (data ?? { events: {}, polls: {} }) as CampusCounts;
}

// ---- Report categories -----------------------------------------------------------

export type Category = {
  id: number;
  slug: string;
  label: string;
  default_severity: Severity;
  page_on_call: boolean;
  sort: number;
  is_active: boolean;
};

export async function loadCategories(sb: Client): Promise<Category[]> {
  const { data, error } = await sb
    .from("report_categories")
    .select("id, slug, label, default_severity, page_on_call, sort, is_active")
    .order("sort");
  fail(error);
  return (data ?? []) as Category[];
}

export async function saveCategory(sb: Client, id: number, patch: Partial<Omit<Category, "id" | "slug" | "sort">>) {
  const { error } = await sb.from("report_categories").update(patch).eq("id", id);
  fail(error);
}

export async function addCategory(
  sb: Client,
  v: { slug: string; label: string; default_severity: Severity; page_on_call: boolean },
  nextSort: number,
) {
  const { error } = await sb.from("report_categories").insert({ ...v, sort: nextSort });
  if (error) {
    // 23505 = unique violation on slug
    throw new Error(error.code === "23505" ? adminCopy.settings.categories.slugTaken : error.message);
  }
}

// ---- Announcements ---------------------------------------------------------------

export type Announcement = {
  id: string;
  title: string;
  body: string;
  scheduled_for: string;
  /** The notification part is done (set at once when no notification was asked for). */
  sent_at: string | null;
  created_at: string;
  show_banner: boolean;
  to_team_chat: boolean;
  send_push: boolean;
  link_url: string | null;
  link_label: string | null;
  banner_until: string | null;
  creator: { display_name: string } | null;
};

export async function loadAnnouncements(sb: Client): Promise<Announcement[]> {
  const { data, error } = await sb
    .from("announcements")
    .select("id, title, body, scheduled_for, sent_at, created_at, show_banner, to_team_chat, send_push, link_url, link_label, banner_until, creator:staff!created_by(display_name)")
    .order("created_at", { ascending: false })
    .limit(50);
  fail(error);
  return (data ?? []) as unknown as Announcement[];
}

/** The campuses I can send an announcement to: the ones I can see. */
export async function loadCampuses(sb: Client) {
  return (await adminListCampuses(sb)).map((c) => ({ id: c.id, name: c.short_name }));
}

/** Which year levels are open at ONE campus. This is that campus's own rule; the app-wide rule is the fallback. */
export async function saveCampusYearLevels(sb: Client, campusId: string, current: CampusSettings, levels: string[]) {
  await adminUpdateCampus(sb, campusId, { settings: { ...current, allowed_year_levels: levels } });
}

export async function createAnnouncement(
  sb: Client,
  v: {
    campusId: string;
    title: string;
    body: string;
    scheduledFor: string | null;
    showBanner: boolean;
    toTeamChat: boolean;
    sendPush: boolean;
    linkUrl: string | null;
    linkLabel: string | null;
  },
  staffId: string,
) {
  const { error } = await sb.from("announcements").insert({
    campus_id: v.campusId,
    title: v.title.trim(),
    body: v.body.trim(),
    ...(v.scheduledFor ? { scheduled_for: v.scheduledFor } : {}),
    show_banner: v.showBanner,
    to_team_chat: v.toTeamChat,
    send_push: v.sendPush,
    link_url: v.linkUrl,
    link_label: v.linkUrl ? v.linkLabel : null,
    created_by: staffId,
  });
  fail(error);
}

/** Only announcements that aren't live yet can go: once students have seen one, it stays on record. */
export async function deleteAnnouncement(sb: Client, id: string) {
  const { error } = await sb.from("announcements").delete().eq("id", id).gt("scheduled_for", new Date().toISOString());
  fail(error);
}

/** Ends a banner early, for everyone. The Team chat message and the record stay. */
export async function takeDownBanner(sb: Client, id: string) {
  const { error } = await sb.from("announcements").update({ banner_until: new Date().toISOString() }).eq("id", id);
  fail(error);
}

/** Is it still showing as a banner? (14 days after going live unless taken down.) */
export function bannerLive(a: Announcement, now = Date.now()): boolean {
  const live = new Date(a.scheduled_for).getTime() <= now;
  const until = a.banner_until ? new Date(a.banner_until).getTime() : new Date(a.scheduled_for).getTime() + 14 * 86_400_000;
  return a.show_banner && live && until > now;
}

// ---- Team (staff) ----------------------------------------------------------------

export type TeamMember = { user_id: string; role: StaffRole; display_name: string; is_active: boolean; created_at: string };

export async function loadTeam(sb: Client): Promise<TeamMember[]> {
  const { data, error } = await sb.from("staff").select("user_id, role, display_name, is_active, created_at").order("created_at");
  fail(error);
  return (data ?? []) as TeamMember[];
}

export async function saveMember(
  sb: Client,
  userId: string,
  patch: Partial<Pick<TeamMember, "role" | "display_name" | "is_active">>,
) {
  const { error } = await sb.from("staff").update(patch).eq("user_id", userId);
  fail(error);
}

/** Finds an existing account by email (staff can search users), then adds them to the team. */
export async function addMember(
  sb: Client,
  v: { email: string; displayName: string; role: StaffRole },
  team: TeamMember[],
) {
  const t = adminCopy.settings.team;
  const email = v.email.trim().toLowerCase();
  const matches = await adminSearchUsers(sb, { query: email, limit: 20 });
  const person = matches.find((m) => m.email?.toLowerCase() === email || m.school_email?.toLowerCase() === email);
  if (!person) throw new Error(t.notFound);
  if (team.some((m) => m.user_id === person.user_id)) throw new Error(t.alreadyStaff);

  const { error } = await sb
    .from("staff")
    .insert({ user_id: person.user_id, role: v.role, display_name: v.displayName.trim() });
  fail(error);
}
