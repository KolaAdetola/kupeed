"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Lock, Upload, X } from "lucide-react";
import { BUCKETS, adminCopy, closeUnderageAccount, levelForAdmissionYear, reviewVerification } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useCampus } from "@/components/campus-context";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { loadRules, loadYearRules } from "../settings/data";

const ac = adminCopy.ageCheck;

type Request = {
  id: string;
  user_id: string;
  method: "school_email" | "student_id";
  id_image_path: string | null;
  created_at: string;
  profiles: {
    first_name: string | null;
    campus_id: string | null;
    /** The school the student chose (or the invite code put them at): shown next to the ID. */
    campuses: { short_name: string } | null;
    year_level: string | null;
    courses: { name: string } | null;
    profile_private: { birth_date: string | null } | null;
    profile_photos: { storage_path: string; position: number }[];
  } | null;
};

const REJECT_REASONS = [
  "ID unreadable or cropped",
  "Name doesn't match profile",
  "Photos don't match ID",
  "Not a current student",
  "Under 18",
  "Suspected fake or duplicate",
];

function hoursSince(iso: string) {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 36e5);
}

function age(birth: string | null | undefined) {
  if (!birth) return null;
  const b = new Date(birth);
  const now = new Date();
  return now.getFullYear() - b.getFullYear() - (now < new Date(now.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0);
}

export function VerificationQueue() {
  const { campusId, loading: campusLoading } = useCampus();
  const [items, setItems] = useState<Request[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Both come from Settings → Verification rules; these are only the starting values.
  const [SLA_HOURS, setSlaHours] = useState(24);
  const [retentionDays, setRetentionDays] = useState(7);
  // Year levels that are open, and whether reviewers should check the admission year on the ID against them.
  const [yearRules, setYearRules] = useState<{ allowed: string[]; flagOn: boolean }>({ allowed: [], flagOn: false });

  useEffect(() => {
    loadRules(getSupabase())
      .then((r) => {
        setSlaHours(r.verification_sla_hours);
        setRetentionDays(r.id_image_retention_days);
      })
      .catch(() => {}); // keep the defaults if settings can't be read
    loadYearRules(getSupabase())
      .then(setYearRules)
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    const { data, error } = await getSupabase()
      .from("verification_requests")
      .select(
        "id, user_id, method, id_image_path, created_at, profiles(first_name, campus_id, campuses(short_name), year_level, courses(name), profile_private(birth_date), profile_photos(storage_path, position))",
      )
      .eq("status", "pending")
      .order("created_at", { ascending: true }); // oldest first: fairest and keeps us inside the SLA
    if (error) return setError(error.message);
    const all = (data ?? []) as unknown as Request[];
    // Follow the campus switcher (the database already hides other campuses from a moderator or verifier).
    const rows = campusId ? all.filter((r) => r.profiles?.campus_id === campusId) : all;
    setItems(rows);
    setSelectedId((cur) => (cur && rows.some((r) => r.id === cur) ? cur : rows[0]?.id ?? null));
  }, [campusId]);

  useEffect(() => {
    if (campusLoading) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount and when the campus changes
    load();
  }, [load, campusLoading]);

  const selected = items?.find((r) => r.id === selectedId) ?? null;

  return (
    <>
      <PageHeader
        title="Verification queue"
        subtitle={`Target: every student reviewed within ${SLA_HOURS} hours${items ? ` · ${items.length} waiting` : ""}`}
      />
      {error && <p role="alert" className="mb-4 rounded-md bg-coral-tint p-3 font-semibold text-ink-fixed">{error}</p>}
      {!items ? (
        <p className="text-muted">Loading queue…</p>
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="flex items-center gap-3 font-semibold text-mint-deep">
            <Check aria-hidden className="size-5" /> Queue&rsquo;s empty. Everyone who applied has been reviewed.
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-wrap items-start gap-5">
          <Card className="min-w-0 flex-[1_1_300px] p-2">
            <ul aria-label="Pending verifications">
              {items.map((r) => {
                const h = hoursSince(r.created_at);
                const late = h >= SLA_HOURS;
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(r.id)}
                      aria-current={r.id === selectedId}
                      className={cn(
                        "flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left",
                        r.id === selectedId ? "bg-coral-tint text-ink-fixed" : "hover:bg-surface",
                      )}
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-bold">{r.profiles?.first_name ?? "No name yet"}</span>
                        <span className="text-xs opacity-75">
                          {r.method === "student_id" ? "Student ID" : "School email"} · {r.profiles?.campuses?.short_name ?? "No campus"} · {h}h ago
                        </span>
                      </span>
                      <Badge variant={late ? "high" : h >= SLA_HOURS - 6 ? "pending" : "default"}>
                        {late ? `${h - SLA_HOURS}h over` : `${SLA_HOURS - h}h left`}
                      </Badge>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>
          {selected && <ReviewPanel key={selected.id} request={selected} retentionDays={retentionDays} yearRules={yearRules} onDone={load} />}
        </div>
      )}
    </>
  );
}

function ReviewPanel({
  request,
  retentionDays,
  yearRules,
  onDone,
}: {
  request: Request;
  retentionDays: number;
  yearRules: { allowed: string[]; flagOn: boolean };
  onDone: () => void;
}) {
  const [idUrl, setIdUrl] = useState<string | null>(null);
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idAge, setIdAge] = useState("");
  const [admission, setAdmission] = useState("");
  const p = request.profiles;

  useEffect(() => {
    const sb = getSupabase();
    // Short-lived URLs: ID images are sensitive and get deleted after review.
    if (request.id_image_path) {
      sb.storage.from(BUCKETS.studentIds).createSignedUrl(request.id_image_path, 300).then(({ data }) => setIdUrl(data?.signedUrl ?? null));
    }
    const paths = [...(p?.profile_photos ?? [])].sort((a, b) => a.position - b.position).map((x) => x.storage_path);
    if (paths.length) {
      sb.storage.from(BUCKETS.photos).createSignedUrls(paths, 300).then(({ data }) =>
        setPhotoUrls((data ?? []).map((d) => d.signedUrl).filter((u): u is string => Boolean(u))),
      );
    }
  }, [request.id_image_path, p?.profile_photos]);

  async function decide(decision: "approve" | "reject" | "reupload") {
    if (decision === "reject" && !reason) return setError("Choose a reason before rejecting.");
    setBusy(true);
    setError(null);
    try {
      await reviewVerification(getSupabase(), request.id, decision, reason || undefined, note || undefined);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const years = age(p?.profile_private?.birth_date);
  const idYears = idAge.trim() === "" ? null : Number(idAge);
  const idKnown = idYears !== null && Number.isInteger(idYears) && idYears >= 0 && idYears <= 99;
  const mismatch = idKnown && years !== null && idYears !== years;
  const under = (idKnown && idYears < 18) || (years !== null && years < 18);
  const alertText =
    idKnown && idYears < 18 ? ac.idUnder(idYears) : years !== null && years < 18 ? ac.profileUnder(years) : mismatch ? ac.mismatch(idYears!, years!) : null;

  // An admission year on the ID that puts the student at a level that isn't open yet.
  const admissionYear = admission.trim() === "" ? null : Number(admission);
  const impliedLevel = admissionYear !== null && Number.isInteger(admissionYear) && admissionYear > 1990 ? levelForAdmissionYear(admissionYear) : null;
  const closedFlag = yearRules.flagOn && impliedLevel !== null && yearRules.allowed.length > 0 && !yearRules.allowed.includes(impliedLevel);

  async function closeAccount() {
    setBusy(true);
    setError(null);
    try {
      await closeUnderageAccount(getSupabase(), request.id, idKnown ? `ID shows ${idYears}` : undefined);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Card className="min-w-0 flex-[2_1_520px]">
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-semibold text-indigo dark:text-ink">{p?.first_name ?? "No name yet"}</h2>
            <p className="text-sm text-muted">
              Submitted {new Date(request.created_at).toLocaleString("en-NG")} · {request.method === "student_id" ? "Student ID upload" : "School email"} · {p?.campuses?.short_name ?? "No campus chosen"}
            </p>
          </div>
          <Badge variant="pending">Pending</Badge>
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-4">
          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold tracking-wide text-muted uppercase">Uploaded student ID</h3>
              <Badge variant="outline"><Lock aria-hidden className="size-3" /> Restricted</Badge>
            </div>
            <div className="flex aspect-[1.6] items-center justify-center overflow-hidden rounded-2xl bg-sunk">
              {idUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <a href={idUrl} target="_blank" rel="noreferrer"><img src={idUrl} alt="Student ID card" className="size-full object-contain" /></a>
              ) : (
                <span className="text-sm text-muted">{request.id_image_path ? "Loading…" : "No image"}</span>
              )}
            </div>
          </section>
          <section className="flex flex-col gap-2">
            <h3 className="text-xs font-bold tracking-wide text-muted uppercase">Profile as submitted</h3>
            <div className="grid grid-cols-3 gap-2">
              {photoUrls.slice(0, 3).map((u, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={u} src={u} alt={`Profile photo ${i + 1}`} className="aspect-square w-full rounded-xl object-cover" />
              ))}
              {photoUrls.length === 0 && <span className="col-span-3 rounded-xl bg-sunk p-6 text-center text-sm text-muted">No photos yet</span>}
            </div>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <div><dt className="text-muted">First name</dt><dd className="font-bold">{p?.first_name ?? "—"}</dd></div>
              <div><dt className="text-muted">{ac.profileAge}</dt><dd className={cn("font-bold", (mismatch || (years !== null && years < 18)) && "text-coral-deep")}>{years ?? "—"}</dd></div>
              <div><dt className="text-muted">Course</dt><dd className="font-bold">{p?.courses?.name ?? "—"}</dd></div>
              <div><dt className="text-muted">Year</dt><dd className="font-bold">{p?.year_level ?? "—"}</dd></div>
            </dl>
          </section>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="id-age">{ac.idAge}</Label>
          <Input id="id-age" type="number" inputMode="numeric" min={0} max={99} className="w-32" value={idAge} onChange={(e) => setIdAge(e.target.value)} aria-describedby="id-age-hint" />
          <p id="id-age-hint" className="text-xs text-muted">{ac.idAgeHint}</p>
        </div>

        {yearRules.flagOn && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="admission-year">{ac.admissionYear}</Label>
            <Input id="admission-year" type="number" inputMode="numeric" min={1990} max={2100} className="w-32" value={admission} onChange={(e) => setAdmission(e.target.value)} aria-describedby="admission-year-hint" />
            <p id="admission-year-hint" className="text-xs text-muted">{ac.admissionYearHint}</p>
          </div>
        )}

        {closedFlag && (
          <div role="alert" className="rounded-2xl border-2 border-coral-deep bg-coral-tint p-4 font-bold text-ink-fixed">
            {ac.closedFlag(admissionYear!, impliedLevel!)}
          </div>
        )}

        {alertText && (
          <div role="alert" className="flex flex-col gap-3 rounded-2xl border-2 border-coral-deep bg-coral-tint p-4 text-ink-fixed">
            <p className="font-bold">{alertText}</p>
            {under && (
              <>
                <p className="text-sm">{ac.suggestion}</p>
                <Button variant="destructive" className="self-start" disabled={busy} onClick={closeAccount}>
                  {busy ? ac.closing : ac.closeUnder}
                </Button>
              </>
            )}
          </div>
        )}

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="reason">Reason (needed to reject)</Label>
            <Select id="reason" value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">Choose a reason…</option>
              {REJECT_REASONS.map((r) => <option key={r}>{r}</option>)}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="note">Internal note</Label>
            <Textarea id="note" rows={2} placeholder="Visible to moderators only" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>

        {error && <p role="alert" className="rounded-md bg-coral-tint p-3 text-sm font-semibold text-ink-fixed">{error}</p>}

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button variant="success" disabled={busy} onClick={() => decide("approve")}><Check /> Approve</Button>
          <Button variant="outline" disabled={busy} onClick={() => decide("reupload")}><Upload /> Request re-upload</Button>
          <Button variant="destructive" disabled={busy} onClick={() => decide("reject")}><X /> Reject</Button>
          <span className="ml-auto flex items-center gap-1.5 text-xs text-muted">
            <Lock aria-hidden className="size-3.5" /> ID image is deleted {retentionDays} {retentionDays === 1 ? "day" : "days"} after a decision
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
