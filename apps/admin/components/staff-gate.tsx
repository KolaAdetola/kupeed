"use client";

import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import type { StaffRole } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Sidebar } from "@/components/sidebar";
import { Button } from "@/components/ui/button";

type Staff = { user_id: string; role: StaffRole; display_name: string };
const StaffContext = createContext<Staff | null>(null);

/** The signed-in moderator (role, display name). Only usable inside <StaffGate>. */
export function useStaff() {
  const s = use(StaffContext);
  if (!s) throw new Error("useStaff must be used inside <StaffGate>");
  return s;
}

/**
 * Shows the dashboard only to active staff. This is a UX gate; the real
 * enforcement is in the database (RLS + require_staff() in every admin RPC).
 */
export function StaffGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [staff, setStaff] = useState<Staff | null | "none">(null);

  useEffect(() => {
    const sb = getSupabase();
    sb.auth.getUser().then(async ({ data }) => {
      if (!data.user) return setStaff("none");
      const { data: row } = await sb
        .from("staff")
        .select("user_id, role, display_name")
        .eq("user_id", data.user.id)
        .eq("is_active", true)
        .maybeSingle();
      setStaff((row as Staff | null) ?? "none");
    });
  }, []);

  if (staff === null) {
    return <div className="flex min-h-dvh items-center justify-center text-muted">Checking access…</div>;
  }

  if (staff === "none") {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <ShieldAlert aria-hidden className="size-10 text-coral-deep" />
        <h1 className="text-xl font-bold">This account isn&rsquo;t on the moderation team</h1>
        <p className="max-w-sm text-sm text-muted">Ask an admin to add you to the staff list, then sign in again.</p>
        <Button
          variant="outline"
          onClick={async () => {
            await getSupabase().auth.signOut();
            router.replace("/login");
            router.refresh();
          }}
        >
          Sign out
        </Button>
      </div>
    );
  }

  return (
    <StaffContext value={staff}>
      <div className="flex min-h-dvh flex-wrap">
        <Sidebar name={staff.display_name} role={staff.role} />
        <main className="min-w-0 flex-[999_1_560px] px-5 py-7 sm:px-8">{children}</main>
      </div>
    </StaffContext>
  );
}
