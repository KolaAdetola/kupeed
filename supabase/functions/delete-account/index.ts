// =====================================================================
// delete-account · Supabase Edge Function (Deno)
//
// Lets a student delete their own account. The app calls it with the student's session, so the caller can only
// ever delete THEMSELVES: the user id comes from the verified JWT, never from the request body.
//
// What it does, in order:
//   1. refuses staff accounts (an admin removes those)
//   2. removes the student's files: profile photos and banner, any ID photo still held, and the photo memories of
//      every couple they were in (the database rows cascade away when the user is deleted, the files don't)
//   3. deletes the auth user. The database cascades the rest: profile, matches, chats, games, couples, notices...
//      Reports, their frozen evidence and the audit log are kept with the user removed (see the init migration).
//
// Deploy with "Verify JWT" switched ON (the default). SUPABASE_URL, SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY are provided automatically.
// =====================================================================

import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// The service role bypasses row-level security: it's needed to delete an auth user and other people's rows.
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

/** Removes every file directly under `{uid}/` in a bucket. */
async function removeFolder(bucket: string, uid: string) {
  const { data, error } = await db.storage.from(bucket).list(uid, { limit: 1000 });
  if (error) throw new Error(`list ${bucket}: ${error.message}`);
  const paths = (data ?? []).filter((f: { id: string | null }) => f.id !== null).map((f: { name: string }) => `${uid}/${f.name}`);
  if (paths.length === 0) return 0;
  const { error: rmError } = await db.storage.from(bucket).remove(paths);
  if (rmError) throw new Error(`remove ${bucket}: ${rmError.message}`);
  return paths.length;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!SUPABASE_URL || !SERVICE_KEY) return json({ error: "not_configured" }, 500);

  // Who is asking? Only the verified token counts.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth, error: authError } = await db.auth.getUser(token);
  if (authError || !auth.user) return json({ error: "unauthorized" }, 401);
  const uid = auth.user.id;

  try {
    const { data: staff } = await db.from("staff").select("user_id").eq("user_id", uid).maybeSingle();
    if (staff) return json({ error: "staff" }, 403);

    // Photo memories belong to the couple, so find them before the cascade removes the rows that name them.
    const { data: memories, error: memError } = await db
      .from("couple_memories")
      .select("storage_path, couples!inner(user_a, user_b)")
      .eq("kind", "photo")
      .or(`user_a.eq.${uid},user_b.eq.${uid}`, { referencedTable: "couples" });
    if (memError) throw new Error(`memories: ${memError.message}`);
    const memoryPaths = (memories ?? []).map((m: { storage_path: string | null }) => m.storage_path).filter((p): p is string => !!p);

    await removeFolder("profile-photos", uid);
    await removeFolder("student-ids", uid);
    if (memoryPaths.length > 0) {
      const { error: rmError } = await db.storage.from("couple-memories").remove(memoryPaths);
      if (rmError) throw new Error(`remove couple-memories: ${rmError.message}`);
    }

    const { error: delError } = await db.auth.admin.deleteUser(uid);
    if (delError) throw new Error(`delete user: ${delError.message}`);
    return json({ ok: true });
  } catch (e) {
    // The student's data is only ever deleted forwards: if a step failed, nothing is half-hidden, and they can try again.
    console.error("delete-account failed", uid, (e as Error).message);
    return json({ error: "failed" }, 500);
  }
});
