import type { SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

export type UserPhoto = { id: string; storage_path: string; position: number; status: "pending" | "approved" | "rejected" };

/**
 * The detail RPC returns photo paths without ids, and removing a photo needs the id.
 * Staff can read profile_photos directly (row-level security), so we ask for them here.
 */
export async function loadUserPhotos(sb: Client, userId: string): Promise<UserPhoto[]> {
  const { data, error } = await sb
    .from("profile_photos")
    .select("id, storage_path, position, status")
    .eq("user_id", userId)
    .order("position");
  if (error) throw new Error(error.message);
  return (data ?? []) as UserPhoto[];
}

export function formatDay(iso: string) {
  return new Date(iso).toLocaleDateString("en-NG", { dateStyle: "medium" });
}

export function formatWhen(iso: string) {
  return new Date(iso).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
}
