"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BadgeCheck, BarChart3, Building2, Flag, LayoutGrid, LogOut, Mail, Settings, Sparkles, Tags, Users } from "lucide-react";
import { APP_NAME, type StaffRole } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const ALL: StaffRole[] = ["admin", "safety_lead", "moderator", "verifier", "campus_rep"];
const SAFETY_TEAM: StaffRole[] = ["admin", "safety_lead", "moderator", "verifier"];

// Who sees what in the menu. The database decides what they can actually do; this only keeps the menu tidy.
const NAV: { href: string; label: string; icon: typeof LayoutGrid; roles: StaffRole[]; needsIdChecks?: boolean }[] = [
  { href: "/", label: "Overview", icon: LayoutGrid, roles: ALL },
  // Student-ID checks are switched off for now (invite codes verify), so this only shows when they're on.
  { href: "/verification", label: "Verification", icon: BadgeCheck, roles: SAFETY_TEAM, needsIdChecks: true },
  { href: "/reports", label: "Reports", icon: Flag, roles: ["admin", "safety_lead", "moderator", "campus_rep"] },
  { href: "/users", label: "Users", icon: Users, roles: ALL },
  { href: "/insights", label: "Safety insights", icon: BarChart3, roles: SAFETY_TEAM },
  { href: "/campuses", label: "Campuses", icon: Building2, roles: ["admin", "campus_rep"] },
  // The waitlist holds email addresses, so only admins see it in the menu (and the database only answers admins).
  { href: "/waitlist", label: "Waitlist", icon: Mail, roles: ["admin"] },
  // Interest tags: admins only (the database refuses everyone else too).
  { href: "/interest-tags", label: "Interest tags", icon: Tags, roles: ["admin"] },
  { href: "/vibe-questions", label: "Vibe questions", icon: Sparkles, roles: ["admin"] },
  { href: "/settings", label: "Settings", icon: Settings, roles: ALL },
];

export function Sidebar({ name, role, idChecks = false }: { name?: string; role?: string; idChecks?: boolean }) {
  const path = usePathname();
  return <SidebarNav path={path} name={name} role={role} idChecks={idChecks} />;
}

function SidebarNav({ path, name, role, idChecks }: { path: string; name?: string; role?: string; idChecks: boolean }) {
  const router = useRouter();
  return (
    <aside className="flex flex-[1_1_240px] flex-col gap-5 bg-indigo px-4 py-6 text-cream lg:max-w-64">
      <div className="flex items-center gap-2 px-2">
        <span className="font-display text-xl font-semibold">{APP_NAME}</span>
        <span className="rounded-md bg-indigo-soft px-1.5 py-0.5 text-[11px] font-bold">Admin</span>
      </div>
      <nav aria-label="Admin" className="flex flex-col gap-1">
        {NAV.filter((item) => item.roles.includes(role as StaffRole) && (!item.needsIdChecks || idChecks)).map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold",
                active ? "bg-coral font-bold text-ink-fixed" : "text-[#D6D3F2] hover:bg-indigo-soft",
              )}
            >
              <Icon aria-hidden className="size-5" />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto flex items-center gap-3 rounded-2xl bg-indigo-soft p-3">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-bold">{name ?? " "}</span>
          <span className="text-xs text-[#C9C6F0] capitalize">{role?.replace("_", " ") ?? " "}</span>
        </span>
        <button
          type="button"
          aria-label="Sign out"
          onClick={async () => {
            await getSupabase().auth.signOut();
            router.replace("/login");
            router.refresh();
          }}
          className="flex size-9 items-center justify-center rounded-lg hover:bg-indigo"
        >
          <LogOut className="size-4" />
        </button>
      </div>
    </aside>
  );
}
