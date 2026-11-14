"use client";

import { useState } from "react";
import { adminCopy, type StaffRole } from "@campus/shared";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ChooseCampus, useCampus } from "@/components/campus-context";
import { useStaff } from "@/components/staff-gate";
import { cn } from "@/lib/utils";
import { ApplicationsTab } from "./applications-tab";
import { CampusList } from "./campus-list";
import { DetailsTab } from "./details-tab";
import { HallsTab, CoursesTab } from "./lists-tab";
import { InvitesTab } from "./invites-tab";
import { TeamTab } from "./team-tab";

const c = adminCopy.campuses;
type Tab = keyof typeof c.tabs;

// Which tabs each role sees. The database enforces the same limits; this just keeps the screen tidy.
const TABS_FOR: Record<StaffRole, Tab[]> = {
  admin: ["details", "halls", "courses", "invites", "team", "applications"],
  campus_rep: ["details", "halls", "courses", "invites"],
  safety_lead: [],
  moderator: [],
  verifier: [],
};

/** Admin → Campuses. Admins see every campus and can add one; a campus representative sees their own. */
export function CampusesView() {
  const staff = useStaff();
  const { campus, campusId, campuses, loading } = useCampus();
  const tabs = TABS_FOR[staff.role];
  const [chosen, setTab] = useState<Tab>("details");
  const tab = tabs.includes(chosen) ? chosen : tabs[0];
  const isAdmin = staff.role === "admin";

  if (tabs.length === 0) return <p className="text-muted">{adminCopy.settings.readOnly(adminCopy.settings.who.admins)}</p>;

  return (
    <>
      <PageHeader title={c.title} subtitle={c.subtitle} />
      {loading ? (
        <p className="text-muted">Loading…</p>
      ) : (
        <div className="flex flex-col gap-5">
          {isAdmin && <CampusList />}

          {/* Applications are about the whole programme, not one campus, so they don't need a campus chosen. */}
          <div role="tablist" aria-label={c.title} className="flex flex-wrap gap-2">
            {tabs.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                id={`ctab-${t}`}
                aria-selected={tab === t}
                aria-controls="campus-panel"
                onClick={() => setTab(t)}
                className={cn("h-10 rounded-full px-5 text-sm font-bold", tab === t ? "bg-primary text-primary-foreground" : "bg-card text-ink ring-1 ring-line")}
              >
                {c.tabs[t]}
              </button>
            ))}
          </div>

          <Card className="max-w-4xl">
            <CardContent id="campus-panel" role="tabpanel" aria-labelledby={`ctab-${tab}`}>
              {tab === "applications" ? (
                <ApplicationsTab />
              ) : !campusId || !campus ? (
                campuses.length === 0 ? <p className="text-muted">{adminCopy.campusBar.noneAssigned}</p> : <ChooseCampus />
              ) : (
                <>
                  {tab === "details" && <DetailsTab campus={campus} isAdmin={isAdmin} />}
                  {tab === "halls" && <HallsTab campusId={campus.id} />}
                  {tab === "courses" && <CoursesTab campusId={campus.id} />}
                  {tab === "invites" && <InvitesTab campus={campus} />}
                  {tab === "team" && <TeamTab campusId={campus.id} />}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
