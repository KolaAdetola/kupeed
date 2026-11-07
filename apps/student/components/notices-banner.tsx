"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { copy } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";

/**
 * A quiet line at the top of the tab screens when the safety team has sent something new (a warning, a report
 * update). It goes away once the notices are opened. No count badges anywhere else, no sound, no nagging.
 */
export function NoticesBanner() {
  const path = usePathname();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const sb = getSupabase();
        const { data } = await sb.auth.getSession();
        if (!data.session) return;
        // RLS: only the student's own notices come back.
        const { count } = await sb.from("user_notices").select("id", { count: "exact", head: true }).is("read_at", null);
        if (alive) setUnread(count ?? 0);
      } catch {
        /* no banner if we can't tell */
      }
    })();
    return () => {
      alive = false;
    };
  }, [path]);

  if (unread === 0 || path.startsWith("/me/notices")) return null;
  return (
    <Link href="/me/notices" className="mb-4 flex min-h-12 items-center gap-3 rounded-2xl bg-card px-4 py-2 shadow-soft">
      <Bell aria-hidden className="size-5 shrink-0 text-indigo dark:text-ink" />
      <span className="flex-1 text-sm font-bold">{copy.notices.unread(unread)}</span>
      <span className="text-sm font-bold text-coral-text underline underline-offset-4">{copy.notices.open}</span>
    </Link>
  );
}
