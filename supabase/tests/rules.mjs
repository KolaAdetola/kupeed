process.on('unhandledRejection', e => { console.log('CRASH', e.message, '|', e.detail ?? '', '|', (e.query ?? '').slice(0,200)); process.exit(2); });
// Server-side product rules, checked as real users through the RPCs. Local PGlite only.
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";

const db = new PGlite({ extensions: { pgcrypto }, loadDataDir: new Blob([readFileSync(new URL("./snapshot.tar.gz", import.meta.url))]) });

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(cond ? "PASS" : "FAIL", name, cond ? "" : extra); };

async function as(uid, sql, params = []) {
  return db.transaction(async (tx) => {
    if (uid) {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: "authenticated" })]);
      await tx.exec(`set local role authenticated`);
    } else await tx.exec(`set local role anon`);
    return (await tx.query(sql, params)).rows;
  });
}
async function err(uid, sql, params = []) {
  try { await as(uid, sql, params); return null; } catch (e) { return e; }
}
const one = async (uid, sql, p) => Object.values((await as(uid, sql, p))[0] ?? {})[0];

const campus = (await db.query(`select id from public.campuses where slug = 'nile'`)).rows[0].id;

async function mkUser(name, gender, { handle } = {}) {
  const id = (await db.query(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [`${name}@example.test`])).rows[0].id;
  await db.query(`update public.profiles set campus_id = $2, first_name = $3, gender = $4, year_level = '300L', intent = 'relationship',
                    verification_status = 'verified', verified_at = now() where id = $1`, [id, campus, name, gender]);
  await db.query(`insert into public.profile_private (user_id, birth_date) values ($1, '2003-01-01')
                  on conflict (user_id) do update set birth_date = excluded.birth_date`, [id]);
  for (const pos of [0, 1]) {
    await db.query(`insert into public.profile_photos (user_id, storage_path, thumb_path, position, status, content_hash)
                    values ($1::uuid, $2, $3, $4, 'approved', encode(sha256(convert_to($2, 'UTF8')), 'hex'))`, [id, `${id}/p${pos}.webp`, `${id}/t${pos}.webp`, pos]);
  }
  await db.query(`update public.profiles set onboarding_completed_at = now() where id = $1`, [id]);
  if (handle) await as(id, `select public.set_my_handle($1, true)`, [handle]);
  return id;
}

const W1 = await mkUser("Ada", "woman", { handle: "ada_w" });
const W2 = await mkUser("Bisi", "woman", { handle: "bisi_w" });
const M1 = await mkUser("Chidi", "man", { handle: "chidi_m" });
const M2 = await mkUser("Dayo", "man", { handle: "dayo_m" });
const STAFF = (await db.query(`insert into auth.users (email, email_confirmed_at) values ('mod@example.test', now()) returning id`)).rows[0].id;
await db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'moderator', 'Mod')`, [STAFF]);
await db.query(`insert into public.staff_campuses (staff_id, campus_id) values ($1, $2)`, [STAFF, campus]);

ok("setup: all four discoverable", (await db.query(`select bool_and(public.is_discoverable(u)) b from unnest($1::uuid[]) u`, [[W1, W2, M1, M2]])).rows[0].b);

// ---- Age and locked fields
const young = (await db.query(`insert into auth.users (email) values ('young@example.test') returning id`)).rows[0].id;
ok("18+: under-18 birth date refused by the database",
   !!(await err(young, `insert into public.profile_private (user_id, birth_date) values ($1, current_date - interval '17 years')
                        on conflict (user_id) do update set birth_date = excluded.birth_date`, [young])));
ok("birth date locked after onboarding", !!(await err(W1, `update public.profile_private set birth_date = '2002-02-02' where user_id = $1`, [W1])));
ok("gender locked after onboarding", !!(await err(W1, `update public.profiles set gender = 'man' where id = $1`, [W1])));

// ---- Direct reads of other students
for (const t of ["profiles", "profile_private", "profile_photos", "profile_interests", "user_settings"]) {
  const col = t === "profiles" ? "id" : "user_id";
  const rows = await as(W1, `select 1 from public.${t} where ${col} = $1`, [M1]);
  ok(`no direct read of another student's ${t}`, rows.length === 0, `${rows.length} rows`);
}
ok("anon cannot call get_my_feed", !!(await err(null, `select public.get_my_feed()`)));

// ---- Feed: women with men only, reasons allowed list
const feedW1 = await one(W1, `select public.get_my_feed()`);
const idsW1 = (feedW1.cards ?? []).map((c) => c.id ?? c.user_id ?? c.profile?.id ?? c.profile?.user_id);
ok("W1 feed contains only men", idsW1.length > 0 && idsW1.every((id) => id === M1 || id === M2), JSON.stringify(idsW1));
ok("hall hidden by default on cards", (feedW1.cards ?? []).every((c) => c.profile.hall == null), JSON.stringify(feedW1.cards?.map(c=>c.profile.hall)));
const allowedReasons = new Set(["shared_interests", "same_intent", "same_course", "shared_answer"]);
const badReason = (feedW1.cards ?? []).flatMap((c) => Object.keys(c.reasons ?? {})).find((k) => !allowedReasons.has(k));
ok("feed reasons are only the allowed keys", !badReason, badReason);
const feedText = JSON.stringify(feedW1);
ok("feed carries no birth date, email, score or interest signal",
   !/birth_date|email|"score"|interested|liked/i.test(feedText), feedText.slice(0, 300));

ok("decision on same gender refused", !!(await err(W1, `select public.record_decision($1, 'interested')`, [W2])));
ok("same gender not findable by handle", (await one(W1, `select public.find_by_handle('bisi_w')`)) === null);

// ---- Interest is never revealed
await as(W1, `select public.record_decision($1, 'interested')`, [M1]);
const feedM1 = JSON.stringify(await one(M1, `select public.get_my_feed()`));
ok("M1's feed does not reveal W1 said Interested", !/interested|liked|score/i.test(feedM1), feedM1.slice(0, 300));
const actM1 = JSON.stringify(await one(M1, `select public.get_my_activity()`));
ok("M1's Activity does not list W1", !actM1.includes(W1));

// ---- Match, chat, unmatch -> past chat
const dec = await one(M1, `select public.record_decision($1, 'interested')`, [W1]);
ok("mutual interest makes a match", dec?.matched === true, JSON.stringify(dec));
const matchId = dec?.match_id;
await as(W1, `select public.send_message($1, 'text', 'hello there')`, [matchId]);
ok("member reads the message", JSON.stringify(await one(M1, `select public.get_messages($1)`, [matchId])).includes("hello there"));
ok("non-member cannot read the chat", !!(await err(W2, `select public.get_messages($1)`, [matchId])) ||
   !JSON.stringify(await one(W2, `select public.get_messages($1)`, [matchId])).includes("hello"));
ok("encrypted body column not readable by students", !!(await err(W1, `select body_enc from public.messages`)));
ok("messages table not insertable directly", !!(await err(W1, `insert into public.messages (match_id, sender_id, kind) values ($1, $2, 'text')`, [matchId, W1])));
await as(W1, `select public.unmatch($1)`, [matchId]);
ok("past chat still readable after unmatch", JSON.stringify(await one(M1, `select public.get_messages($1)`, [matchId])).includes("hello there"));
ok("cannot send after unmatch", !!(await err(M1, `select public.send_message($1, 'text', 'hi again')`, [matchId])));
const req = await one(M1, `select public.send_connection_request($1)`, [W1]).catch((e) => ({ error: e.message }));
ok("unmatched person's request is silently 'sent'", req?.status === "sent", JSON.stringify(req));
ok("...and nothing reaches the unmatcher",
   !JSON.stringify(await one(W1, `select public.get_my_connection_requests()`)).includes(M1));

// ---- Blocks
await as(W2, `select public.block_user($1)`, [M2]);
ok("blocked person can't find the blocker by handle", (await one(M2, `select public.find_by_handle('bisi_w')`)) === null);
const feedW2 = await one(W2, `select public.get_my_feed()`);
ok("blocked person not in blocker's feed", !JSON.stringify(feedW2).includes(M2));
const feedM2 = await one(M2, `select public.get_my_feed()`);
ok("blocker not in blocked person's feed", !JSON.stringify(feedM2).includes(W2));

// ---- Photo gate
await db.query(`update public.profile_photos set status = 'rejected' where user_id = $1`, [M2]);
const lockM2 = await one(M2, `select public.get_my_feed()`);
ok("no approved photo: own feed locked", lockM2?.locked === true || lockM2?.state === "locked", JSON.stringify(lockM2).slice(0, 200));
ok("no approved photo: not findable", (await one(W1, `select public.find_by_handle('dayo_m')`)) === null);

// ---- Storage: only approved files and the current banner
await db.query(`insert into storage.objects (bucket_id, name) values ('profile-photos', $1), ('profile-photos', $2), ('profile-photos', $3)`, [`${M1}/p0.webp`, `${M1}/old-removed.webp`, `${M1}/t0.webp`]);
await db.query(`insert into public.profile_photos (user_id, storage_path, position, status, content_hash) values ($1::uuid, $2, 3, 'rejected', encode(sha256(convert_to($2, 'UTF8')), 'hex'))`, [M1, `${M1}/old-removed.webp`]);
await db.query(`insert into public.daily_suggestions (user_id, suggested_id, for_date) values ($1, $2, current_date) on conflict do nothing`, [W2, M1]).catch(() => {});
const seen = (await as(W2, `select name from storage.objects where bucket_id = 'profile-photos' and name like $1 order by name`, [M1 + '/%'])).map((r) => r.name.split("/")[1]);
ok("viewer sees approved photo + thumb only", seen.join() === "p0.webp,t0.webp", seen.join());
const own = (await as(M1, `select name from storage.objects where bucket_id = 'profile-photos' and name like $1`, [M1 + '/%'])).length;
ok("owner still sees all own files", own === 3, String(own));
const staffSees = (await as(STAFF, `select name from storage.objects where bucket_id = 'profile-photos' and name like $1`, [M1 + '/%'])).length;
ok("staff still sees removed photo for moderation", staffSees === 3, String(staffSees));
ok("stranger with no link (M2) sees nothing", (await as(M2, `select 1 from storage.objects where name like $1`, [M1 + '/%'])).length === 0);

// ---- Batches and caps
const settings = Object.fromEntries((await db.query(`select key, value from public.app_settings where key in ('suggestions_per_batch','batch_refill_hours','max_batches_per_day')`)).rows.map((r) => [r.key, r.value]));
ok("batch settings exist", Object.keys(settings).length === 3, JSON.stringify(settings));
const again = await one(W2, `select public.get_my_feed()`);
ok("second call returns same batch or a wait, never a new batch", (again.cards?.length ?? 0) <= Number(settings.suggestions_per_batch), JSON.stringify(again).slice(0, 200));

// ---- No server function logs or exposes message text
const leak = (await db.query(`select count(*)::int n from net.calls where body::text ilike '%hello there%'`)).rows[0].n;
ok("push calls never carry message text", leak === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

