"use client";

import { useCallback, useEffect, useState } from "react";
import { adminCopy, adminSetStaffCampuses, type StaffRole } from "@campus/shared";
import { useCampus } from "@/components/campus-context";
import { getSupabase } from "@/lib/supabase/client";
import { useStaff } from "@/components/staff-gate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { addMember, loadTeam, saveMember, type TeamMember } from "./data";
import { Checkbox, Intro, Message, Row } from "./section-ui";

const c = adminCopy.settings;
const t = c.team;
const ROLES = Object.keys(t.roles) as StaffRole[];

export function TeamSection() {
  const staff = useStaff();
  const canEdit = staff.role === "admin";
  const [team, setTeam] = useState<TeamMember[] | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setTeam(await loadTeam(getSupabase()));
    } catch {
      setError(c.loadFailed);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load]);

  if (!team) return error ? <Message error={error} /> : <p className="text-muted">Loading…</p>;

  const activeAdmins = team.filter((m) => m.is_active && m.role === "admin").length;

  const result = async (message: string | null, err: string | null) => {
    setOk(message);
    setError(err);
    if (!err) await load();
  };

  return (
    <div className="flex flex-col gap-4">
      <Intro>{t.intro}</Intro>
      {!canEdit && <Intro>{c.readOnly(c.who.admins)}</Intro>}
      <Message ok={ok} error={error} />

      <ul className="flex flex-col gap-3">
        {team.map((m) => (
          <MemberRow
            key={m.user_id}
            member={m}
            isSelf={m.user_id === staff.user_id}
            canEdit={canEdit}
            isLastAdmin={m.is_active && m.role === "admin" && activeAdmins === 1}
            onResult={result}
          />
        ))}
      </ul>

      {canEdit && <AddMember team={team} onResult={result} />}
    </div>
  );
}

type Result = (ok: string | null, error: string | null) => void | Promise<void>;

function MemberRow({
  member,
  isSelf,
  canEdit,
  isLastAdmin,
  onResult,
}: {
  member: TeamMember;
  isSelf: boolean;
  canEdit: boolean;
  isLastAdmin: boolean;
  onResult: Result;
}) {
  const [name, setName] = useState(member.display_name);
  const [role, setRole] = useState(member.role);
  const [active, setActive] = useState(member.is_active);
  const [busy, setBusy] = useState(false);

  // You can't edit yourself, so you can't lock yourself out.
  const locked = !canEdit || isSelf;
  const dirty = name !== member.display_name || role !== member.role || active !== member.is_active;

  async function save() {
    if (name.trim().length < 2) return onResult(null, t.nameInvalid);
    if (isLastAdmin && (role !== "admin" || !active)) return onResult(null, t.lastAdmin);
    setBusy(true);
    try {
      await saveMember(getSupabase(), member.user_id, { display_name: name.trim(), role, is_active: active });
      await onResult(c.saved, null);
    } catch (e) {
      await onResult(null, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Row>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold">{member.display_name}</span>
        {isSelf && <Badge variant="outline">{t.you}</Badge>}
        {!member.is_active && <Badge variant="banned">{t.inactive}</Badge>}
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`name-${member.user_id}`}>{t.name}</Label>
          <Input id={`name-${member.user_id}`} disabled={locked} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`role-${member.user_id}`}>{t.role}</Label>
          <Select id={`role-${member.user_id}`} disabled={locked} value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t.roles[r]}
              </option>
            ))}
          </Select>
          <p className="text-xs text-muted">{t.roleHints[role]}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Checkbox checked={active} disabled={locked} onChange={setActive}>
          {t.active}
        </Checkbox>
        {isSelf && canEdit && <p className="text-xs text-muted">{t.youNote}</p>}
        {!locked && (
          <Button className="ml-auto" disabled={!dirty || busy} onClick={save}>
            {busy ? c.saving : c.save}
          </Button>
        )}
      </div>
      {canEdit && member.role !== "admin" && <StaffCampuses userId={member.user_id} role={member.role} onResult={onResult} />}
    </Row>
  );
}

/** Which campuses a moderator, safety lead, verifier or campus representative looks after. Admins see all of them. */
function StaffCampuses({ userId, role, onResult }: { userId: string; role: StaffRole; onResult: Result }) {
  const { campuses } = useCampus();
  const k = adminCopy.campuses.team;
  const [mine, setMine] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    getSupabase()
      .from("staff_campuses")
      .select("campus_id")
      .eq("staff_id", userId)
      .then(({ data }) => alive && setMine(((data ?? []) as { campus_id: string }[]).map((r) => r.campus_id)));
    return () => {
      alive = false;
    };
  }, [userId]);

  if (!mine) return null;

  async function save(next: string[]) {
    setBusy(true);
    try {
      await adminSetStaffCampuses(getSupabase(), userId, next);
      setMine(next);
      await onResult(k.saved, null);
    } catch (e) {
      await onResult(null, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset className="flex flex-col gap-2" disabled={busy}>
      <legend className="text-sm font-semibold">{k.title}</legend>
      {mine.length === 0 && <p className="text-xs text-muted">{role === "campus_rep" ? adminCopy.campuses.team.empty : k.empty}</p>}
      <div className="flex flex-wrap gap-4">
        {campuses.map((x) => (
          <Checkbox
            key={x.id}
            checked={mine.includes(x.id)}
            onChange={(on) => save(on ? [...mine, x.id] : mine.filter((id) => id !== x.id))}
          >
            {x.short_name}
          </Checkbox>
        ))}
      </div>
    </fieldset>
  );
}

function AddMember({ team, onResult }: { team: TeamMember[]; onResult: Result }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<StaffRole>("moderator");
  const [busy, setBusy] = useState(false);

  async function add() {
    if (!email.includes("@")) return onResult(null, t.emailInvalid);
    if (name.trim().length < 2) return onResult(null, t.nameInvalid);
    setBusy(true);
    try {
      await addMember(getSupabase(), { email, displayName: name, role }, team);
      setEmail("");
      setName("");
      setRole("moderator");
      await onResult(t.added, null);
    } catch (e) {
      await onResult(null, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="add-member" className="flex flex-col gap-3 rounded-2xl border-2 border-dashed border-line p-4">
      <h3 id="add-member" className="font-display text-lg font-semibold text-indigo dark:text-ink">
        {t.addTitle}
      </h3>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="member-email">{t.email}</Label>
          <Input id="member-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
          <p className="text-xs text-muted">{t.emailHint}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="member-name">{t.name}</Label>
          <Input id="member-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="member-role">{t.role}</Label>
          <Select id="member-role" value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t.roles[r]}
              </option>
            ))}
          </Select>
          <p className="text-xs text-muted">{t.roleHints[role]}</p>
        </div>
      </div>
      <div>
        <Button disabled={busy} onClick={add}>
          {busy ? c.saving : t.add}
        </Button>
      </div>
    </section>
  );
}
