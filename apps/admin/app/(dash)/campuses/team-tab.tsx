"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { adminCopy, type StaffRole } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Intro } from "../settings/section-ui";

const k = adminCopy.campuses.team;

type Member = { user_id: string; display_name: string; role: StaffRole; is_active: boolean };

/** Who looks after this campus (read-only; people are assigned in Settings > Team). Admins see every campus anyway. */
export function TeamTab({ campusId }: { campusId: string }) {
  const [members, setMembers] = useState<Member[] | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const sb = getSupabase();
      const { data: links } = await sb.from("staff_campuses").select("staff_id").eq("campus_id", campusId);
      const ids = ((links ?? []) as { staff_id: string }[]).map((l) => l.staff_id);
      if (ids.length === 0) return alive && setMembers([]);
      const { data } = await sb.from("staff").select("user_id, display_name, role, is_active").in("user_id", ids).order("display_name");
      if (alive) setMembers((data ?? []) as Member[]);
    })();
    return () => {
      alive = false;
    };
  }, [campusId]);

  return (
    <div className="flex flex-col gap-4">
      <Intro>{k.hint}</Intro>
      {!members ? (
        <p className="text-muted">Loading…</p>
      ) : members.length === 0 ? (
        <Intro>{k.empty}</Intro>
      ) : (
        <ul className="flex flex-col gap-2">
          {members.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-sunk px-4 py-3">
              <span className="font-bold">{m.display_name}</span>
              <Badge variant="outline">{adminCopy.settings.team.roles[m.role]}</Badge>
              {!m.is_active && <Badge variant="banned">{adminCopy.settings.team.inactive}</Badge>}
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm">
        <Link href="/settings" className="font-bold text-coral-deep underline underline-offset-4">
          {adminCopy.settings.tabs.team}
        </Link>
      </p>
    </div>
  );
}
