// Account deletion: a student with real history must be deletable (what the delete-account function does last:
// auth.admin.deleteUser = delete from auth.users). Local PGlite only.
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";

const db = new PGlite({ extensions: { pgcrypto }, loadDataDir: new Blob([readFileSync(new URL("./snapshot.tar.gz", import.meta.url))]) });
let fail = 0;
const ok = (name, cond, extra = "") => { if (!cond) fail++; console.log(cond ? "PASS" : "FAIL", name, cond ? "" : extra); };

async function as(uid, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: "authenticated" })]);
    await tx.exec(`set local role authenticated`);
    return (await tx.query(sql, params)).rows;
  });
}
const one = async (uid, sql, p) => Object.values((await as(uid, sql, p))[0] ?? {})[0];
const step = async (name, fn) => { try { await fn(); } catch (e) { console.log("setup step failed:", name, "-", e.message); } };

const campus = (await db.query(`select id from public.campuses where slug = 'nile'`)).rows[0].id;
async function mkUser(name, gender, handle) {
  const id = (await db.query(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [`${name}@example.test`])).rows[0].id;
  await db.query(`update public.profiles set campus_id = $2, first_name = $3, gender = $4, year_level = '300L', intent = 'relationship',
                    verification_status = 'verified', verified_at = now() where id = $1`, [id, campus, name, gender]);
  await db.query(`insert into public.profile_private (user_id, birth_date) values ($1, '2003-01-01')
                  on conflict (user_id) do update set birth_date = excluded.birth_date`, [id]);
  for (const pos of [0, 1]) {
    await db.query(`insert into public.profile_photos (user_id, storage_path, thumb_path, position, status, content_hash)
                    values ($1::uuid, $2, $3, $4, 'approved', encode(sha256(convert_to($2, 'UTF8')), 'hex'))`,
                   [id, `${id}/p${pos}.webp`, `${id}/t${pos}.webp`, pos]);
  }
  await db.query(`update public.profiles set onboarding_completed_at = now() where id = $1`, [id]);
  await as(id, `select public.set_my_handle($1, true)`, [handle]);
  return id;
}

const W = await mkUser("Ada", "woman", "ada_w");
const M = await mkUser("Chidi", "man", "chidi_m");
const M2 = await mkUser("Dayo", "man", "dayo_m");
const STAFF = (await db.query(`insert into auth.users (email, email_confirmed_at) values ('mod@example.test', now()) returning id`)).rows[0].id;
await db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Mod')`, [STAFF]);

// Give W (the person deleting) a realistic history.
let matchId;
await step("consents", () => db.query(`insert into public.consents (user_id, document, version, granted) select $1, document, version, true from (values ('terms','1'),('privacy','1')) v(document, version)`, [W]));
await step("feed", () => as(W, `select public.get_my_feed()`));
await step("feed M", () => as(M, `select public.get_my_feed()`));
await step("decide W→M", () => as(W, `select public.record_decision($1, 'interested')`, [M]));
await step("decide M→W", async () => { matchId = (await one(M, `select public.record_decision($1, 'interested')`, [W]))?.match_id; });
await step("messages", async () => {
  await as(W, `select public.send_message($1, 'text', 'hi')`, [matchId]);
  await as(M, `select public.send_message($1, 'text', 'hello')`, [matchId]);
});
await step("decide W→M2 pass", () => as(W, `select public.record_decision($1, 'pass')`, [M2]));
await step("handle lookup + request", async () => { await as(W, `select public.find_by_handle('dayo_m')`); await as(W, `select public.send_connection_request($1)`, [M2]); });
await step("report W reports M", async () => {
  const cat = (await db.query(`select id from public.report_categories order by id limit 1`)).rows[0].id;
  await as(W, `select public.submit_report($1, $2::smallint, 'chat', $3, 'details', false, false)`, [M, cat, matchId]);
});
await step("M reports W", async () => {
  const cat = (await db.query(`select id from public.report_categories order by id limit 1`)).rows[0].id;
  await as(M, `select public.submit_report($1, $2::smallint, 'chat', $3, 'details', true, false)`, [W, cat, matchId]);
});
await step("staff note on W", () => as(STAFF, `select public.moderate_user($1, 'warn', 'test warning', null)`, [W]));
await step("block M2", () => as(W, `select public.block_user($1)`, [M2]));
await step("daily question", async () => {
  const q = await one(W, `select public.get_daily_question()`);
  if (q?.id && q?.options?.[0]) await as(W, `select public.answer_daily_question($1, $2)`, [q.id, q.options[0].id ?? 0]);
});

const counts = (await db.query(`select (select count(*) from public.matches)::int m, (select count(*) from public.messages)::int msg,
   (select count(*) from public.reports)::int r, (select count(*) from public.moderation_actions)::int ma,
   (select count(*) from public.consents)::int c`)).rows[0];
console.log("history before delete:", JSON.stringify(counts));

// The delete-account function's last step.
let deleteError = null;
try { await db.query(`delete from auth.users where id = $1`, [W]); } catch (e) { deleteError = e; }
ok("a student with history can be deleted", !deleteError,
   deleteError && `${deleteError.message} | ${deleteError.detail ?? ""} | ${deleteError.where ?? ""} | table ${deleteError.table ?? "?"} constraint ${deleteError.constraint ?? "?"}`);
if (!deleteError) {
  const left = (await db.query(`select (select count(*) from public.profiles where id = $1)::int p, (select count(*) from public.reports)::int r,
     (select count(*) from public.moderation_actions)::int ma`, [W])).rows[0];
  ok("profile gone", left.p === 0);
  ok("reports and audit log kept", left.r === counts.r && left.ma >= counts.ma, JSON.stringify(left));
}
// And someone who was ONLY on the other end (matched, reported) can also delete.
let e2 = null;
try { await db.query(`delete from auth.users where id = $1`, [M]); } catch (e) { e2 = e; }
ok("the other person can be deleted too", !e2, e2 && `${e2.message} | ${e2.detail ?? ""} | ${e2.where ?? ""}`);
process.exit(fail ? 1 : 0);
