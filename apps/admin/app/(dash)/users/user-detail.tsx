"use client";

import { useCallback, useEffect, useState } from "react";
import { BUCKETS, adminCopy, adminRemovePhoto, adminUserDetail, removeBanner, intentLabels, type AdminUserDetail, type AdminUserRow, type VerificationStatus } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useStaff } from "@/components/staff-gate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { SEVERITY_VARIANT, STATUS_VARIANT } from "../reports/report-detail";
import { formatDay, formatWhen, loadUserPhotos, type UserPhoto } from "./data";
import { HandleReset } from "./handle-reset";
import { UserActions } from "./user-actions";

const c = adminCopy.users;
const f = c.facts;
const ACTIVITY_KEYS = ["matches", "chats_active", "reports_received", "reports_filed", "times_blocked"] as const;

export const VERIFICATION_VARIANT: Record<VerificationStatus, "verified" | "pending" | "default" | "suspended"> = {
  verified: "verified",
  pending: "pending",
  unverified: "default",
  rejected: "suspended",
  reupload_requested: "suspended",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-bold tracking-wide text-muted uppercase">{title}</h3>
      {children}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="font-bold wrap-break-word">{value ?? f.none}</dd>
    </div>
  );
}

export function UserDetailPanel({ row, onChanged }: { row: AdminUserRow; onChanged: (message?: string) => void }) {
  const staff = useStaff();
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [photos, setPhotos] = useState<UserPhoto[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const sb = getSupabase();
    try {
      const [d, p] = await Promise.all([adminUserDetail(sb, row.user_id), loadUserPhotos(sb, row.user_id)]);
      setDetail(d);
      setPhotos(p);
      setError(null);
      const paths = p.filter((x) => x.status !== "rejected").map((x) => x.storage_path);
      if (paths.length) {
        const { data } = await sb.storage.from(BUCKETS.photos).createSignedUrls(paths, 300);
        setUrls(Object.fromEntries((data ?? []).flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl] as const] : []))));
      }
    } catch {
      setError(c.detailFailed);
    }
  }, [row.user_id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    reload();
  }, [reload]);

  const done = (message: string) => {
    setNotice(message);
    reload();
    onChanged(); // refresh the list row (status badge, report count)
  };

  if (error && !detail) {
    return (
      <Card className="min-w-0 flex-[2_1_520px]">
        <CardContent>
          <p role="alert" className="rounded-md bg-coral-tint p-3 text-sm font-semibold text-ink-fixed">{error}</p>
        </CardContent>
      </Card>
    );
  }
  if (!detail) {
    return (
      <Card className="min-w-0 flex-[2_1_520px]">
        <CardContent className="text-muted">{c.loading}</CardContent>
      </Card>
    );
  }

  const p = detail.profile;
  const a = detail.activity_30d;

  return (
    <Card className="min-w-0 flex-[2_1_520px]">
      <CardContent className="flex flex-col gap-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="font-display text-2xl font-semibold text-indigo dark:text-ink">{p.first_name ?? c.noName}</h2>
            <p className="text-sm text-muted">{c.joined(formatDay(p.joined_at))}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant={VERIFICATION_VARIANT[p.verification_status]}>{c.verification[p.verification_status]}</Badge>
            <Badge variant={p.account_status === "active" ? "verified" : p.account_status === "banned" ? "banned" : "suspended"}>
              {c.account[p.account_status]}
            </Badge>
            {p.is_paused && <Badge variant="outline">{c.paused}</Badge>}
          </div>
        </header>

        {p.account_status === "suspended" && p.suspended_until && (
          <p className="rounded-2xl bg-coral-tint p-3 text-sm font-semibold text-ink-fixed">{c.suspendedUntil(formatDay(p.suspended_until))}</p>
        )}
        {notice && (
          <p role="status" className="rounded-md bg-mint-tint p-3 text-sm font-semibold text-ink-fixed">{notice}</p>
        )}

        <Section title={c.sections.profile}>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(180px,100%),1fr))] gap-4 text-sm">
            <Fact label={f.handle} value={p.handle ? `@${p.handle}` : null} />
            <Fact label={f.email} value={row.email} />
            <Fact label={f.schoolEmail} value={p.school_email} />
            <Fact label={f.age} value={p.age} />
            <Fact label={f.course} value={p.course ?? row.course} />
            <Fact label={f.year} value={row.year_level} />
            <Fact label={f.hall} value={p.hall} />
            <Fact label={f.intent} value={p.intent ? intentLabels[p.intent] : null} />
            <Fact label={f.method} value={p.verification_method ? c.method[p.verification_method] : null} />
            <Fact label={f.lastActive} value={p.last_active_at ? formatWhen(p.last_active_at) : c.neverActive} />
          </dl>
          {p.handle && (staff.role === "admin" || staff.role === "safety_lead" || staff.role === "moderator") && (
            <HandleReset key={p.handle} userId={p.user_id} handle={p.handle} onDone={done} />
          )}
          {p.prompts && p.prompts.length > 0 && (
            <dl className="mt-2 flex flex-col gap-2 text-sm">
              {p.prompts.map((x) => (
                <div key={x.question}>
                  <dt className="text-muted">{x.question}</dt>
                  <dd className="font-semibold">{x.answer}</dd>
                </div>
              ))}
            </dl>
          )}
        </Section>

        <Section title={c.photos.title}>
          <PhotoGrid photos={photos} urls={urls} canRemove={staff.role !== "verifier" && staff.role !== "campus_rep"} onRemoved={() => done(c.photos.done)} />
        </Section>

        <Section title={c.banner.title}>
          <BannerRow
            userId={row.user_id}
            banner={detail.profile.banner}
            canRemove={staff.role !== "verifier" && staff.role !== "campus_rep"}
            onRemoved={() => done(c.banner.done)}
          />
        </Section>

        <Section title={c.activity.title}>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(110px,1fr))] gap-3">
            {ACTIVITY_KEYS.map((k) => (
              <div key={k} className="rounded-2xl bg-sunk p-3">
                <dd className="font-display text-2xl font-semibold text-indigo dark:text-ink">{a[k]}</dd>
                <dt className="text-xs text-muted">{c.activity[k]}</dt>
              </div>
            ))}
          </dl>
        </Section>

        <Section title={c.sections.reports}>
          {detail.reports.length === 0 ? (
            <p className="text-sm text-muted">{c.noReports}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {detail.reports.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-sunk p-3 text-sm">
                  <span className="font-bold">{c.reportLine(r.ref)}</span>
                  <span>{r.reason}</span>
                  <Badge variant={SEVERITY_VARIANT[r.severity]}>{adminCopy.reports.severity[r.severity]}</Badge>
                  <Badge variant={STATUS_VARIANT[r.status]}>{adminCopy.reports.status[r.status]}</Badge>
                  <span className="ml-auto text-xs text-muted">{formatDay(r.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={c.sections.history}>
          {detail.moderation_history.length === 0 ? (
            <p className="text-sm text-muted">{c.noHistory}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {detail.moderation_history.map((h, i) => (
                <li key={i} className="rounded-xl bg-sunk p-3 text-sm">
                  <p className="font-bold capitalize">
                    {h.action.replaceAll("_", " ")}
                    {h.ends_at && <span className="font-normal"> {c.until(formatDay(h.ends_at))}</span>}
                    <span className="font-normal text-muted">
                      {" "}
                      · {h.by ?? "Staff"} · {formatWhen(h.at)}
                      {h.report_ref ? ` · ${c.reportLine(h.report_ref)}` : ""}
                    </span>
                  </p>
                  <p>{h.note}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={c.sections.verification}>
          {detail.verification_requests.length === 0 ? (
            <p className="text-sm text-muted">{c.noVerification}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {detail.verification_requests.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-sunk p-3 text-sm">
                  <span className="font-bold">{c.method[v.method]}</span>
                  <Badge variant={v.status === "approved" ? "verified" : v.status === "pending" ? "pending" : "suspended"}>
                    {v.status.replaceAll("_", " ")}
                  </Badge>
                  {v.reject_reason && <span className="text-muted">{v.reject_reason}</span>}
                  <span className="ml-auto text-xs text-muted">{formatDay(v.submitted_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {staff.role !== "verifier" && (
          <UserActions key={`${p.user_id}-${p.account_status}`} userId={p.user_id} status={p.account_status} onDone={done} />
        )}
      </CardContent>
    </Card>
  );
}

function PhotoGrid({
  photos,
  urls,
  canRemove,
  onRemoved,
}: {
  photos: UserPhoto[];
  urls: Record<string, string>;
  canRemove: boolean;
  onRemoved: () => void;
}) {
  const [removing, setRemoving] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const p = c.photos;

  if (photos.length === 0) return <p className="text-sm text-muted">{p.none}</p>;

  async function remove(id: string) {
    if (note.trim().length < 3) return setError(p.needNote);
    setBusy(true);
    setError(null);
    try {
      await adminRemovePhoto(getSupabase(), id, note.trim());
      setRemoving(null);
      setNote("");
      onRemoved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {photos.map((ph) => {
          const gone = ph.status === "rejected";
          return (
            <li key={ph.id} className="flex flex-col gap-1.5">
              <div className={cn("relative aspect-3/4 overflow-hidden rounded-xl bg-sunk", gone && "opacity-40")}>
                {!gone && urls[ph.storage_path] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={urls[ph.storage_path]} alt={`Photo ${ph.position + 1}`} className="size-full object-cover" />
                )}
                {gone && <Badge variant="banned" className="absolute bottom-1.5 left-1.5">{p.removed}</Badge>}
              </div>
              {canRemove && !gone && (
                <Button size="sm" variant="destructive" onClick={() => { setRemoving(ph.id); setError(null); }}>
                  {p.remove}
                </Button>
              )}
            </li>
          );
        })}
      </ul>

      {removing && (
        <div className="flex flex-col gap-2 rounded-2xl bg-sunk p-3">
          <Label htmlFor="photo-note">{p.remove}</Label>
          <Textarea id="photo-note" rows={2} placeholder={p.notePlaceholder} value={note} onChange={(e) => setNote(e.target.value)} />
          {error && <p role="alert" className="text-sm font-semibold text-coral-deep">{error}</p>}
          <div className="flex gap-2">
            <Button variant="destructive" disabled={busy} onClick={() => remove(removing)}>
              {busy ? adminCopy.users.actions.saving : p.confirm}
            </Button>
            <Button variant="ghost" onClick={() => { setRemoving(null); setNote(""); setError(null); }}>
              {p.cancel}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** A student's banner. A built-in theme needs nothing; a photo can be taken down like any other photo. */
function BannerRow({
  userId,
  banner,
  canRemove,
  onRemoved,
}: {
  userId: string;
  banner: { kind: string; value: string } | null | undefined;
  canRemove: boolean;
  onRemoved: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const b = c.banner;
  const path = banner?.kind === "photo" ? banner.value : null;

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    getSupabase()
      .storage.from(BUCKETS.photos)
      .createSignedUrl(path, 300)
      .then(({ data }) => !cancelled && setUrl(data?.signedUrl ?? null));
    return () => {
      cancelled = true;
    };
  }, [path]);

  if (!path) return <p className="text-sm text-muted">{b.theme}</p>;

  async function remove() {
    if (note.trim().length < 3) return setError(b.needNote);
    setBusy(true);
    setError(null);
    try {
      await removeBanner(getSupabase(), userId, note.trim());
      setOpen(false);
      setNote("");
      onRemoved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="h-28 overflow-hidden rounded-xl bg-sunk">
        {url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={b.title} className="size-full object-cover" />
        )}
      </div>
      {canRemove && !open && (
        <Button size="sm" variant="destructive" className="self-start" onClick={() => setOpen(true)}>
          {b.remove}
        </Button>
      )}
      {open && (
        <div className="flex flex-col gap-2 rounded-2xl bg-sunk p-3">
          <Label htmlFor="banner-note">{b.remove}</Label>
          <Textarea id="banner-note" rows={2} placeholder={b.notePlaceholder} value={note} onChange={(e) => setNote(e.target.value)} />
          {error && <p role="alert" className="text-sm font-semibold text-coral-deep">{error}</p>}
          <div className="flex gap-2">
            <Button variant="destructive" disabled={busy} onClick={remove}>
              {busy ? adminCopy.users.actions.saving : b.confirm}
            </Button>
            <Button variant="ghost" onClick={() => { setOpen(false); setNote(""); setError(null); }}>
              {c.photos.cancel}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
