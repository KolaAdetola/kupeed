"use client";

import { useState } from "react";
import { adminCopy } from "@campus/shared";
import { PageHeader } from "@/components/page-header";
import { useStaff } from "@/components/staff-gate";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { AnnouncementsSection } from "./announcements-section";
import { CategoriesSection } from "./categories-section";
import { RulesSection } from "./rules-section";
import { TeamSection } from "./team-section";
import { WhoCanJoinSection } from "./who-can-join-section";
import { SpotsSection } from "./spots-section";
import { CampusSection } from "./campus-section";

const c = adminCopy.settings;
type Tab = keyof typeof c.tabs;
const ALL_TABS = Object.keys(c.tabs) as Tab[];
// A campus representative looks after their campus's content only: the campus tab and the meetup spots.
const REP_TABS: Tab[] = ["campus", "spots"];

export function SettingsView() {
  const staff = useStaff();
  const TABS = staff.role === "campus_rep" ? REP_TABS : ALL_TABS;
  const [chosen, setTab] = useState<Tab>("rules");
  const tab = TABS.includes(chosen) ? chosen : TABS[0];

  return (
    <>
      <PageHeader title={c.title} subtitle={c.subtitle} />

      <div role="tablist" aria-label={c.title} className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`tab-${t}`}
            aria-selected={tab === t}
            aria-controls="settings-panel"
            onClick={() => setTab(t)}
            className={cn(
              "h-10 rounded-full px-5 text-sm font-bold",
              tab === t ? "bg-primary text-primary-foreground" : "bg-card text-ink ring-1 ring-line",
            )}
          >
            {c.tabs[t]}
          </button>
        ))}
      </div>

      <Card className="max-w-4xl">
        <CardContent id="settings-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {tab === "rules" && <RulesSection />}
          {tab === "who" && <WhoCanJoinSection />}
          {tab === "campus" && <CampusSection />}
          {tab === "spots" && <SpotsSection />}
          {tab === "categories" && <CategoriesSection />}
          {tab === "announcements" && <AnnouncementsSection />}
          {tab === "team" && <TeamSection />}
        </CardContent>
      </Card>
    </>
  );
}
