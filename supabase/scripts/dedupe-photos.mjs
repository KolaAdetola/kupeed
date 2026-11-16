#!/usr/bin/env node
// One-off clean-up for duplicate profile photos (run once, after migration 20261202000000_photo_hashes.sql).
//
// For every profile photo it downloads the stored file, hashes it with SHA-256 (the same hash the app now computes before
// uploading), keeps the copy in the lowest position for each student, deletes the other rows and their files (full size
// and thumbnail), closes the gaps in positions, and fills in content_hash on the photos that stay.
//
// Dry run (changes nothing, prints what it would remove):
//   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=... node supabase/scripts/dedupe-photos.mjs
// Apply:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node supabase/scripts/dedupe-photos.mjs --apply
//
// The service role key bypasses row-level security: run it from your own machine, never commit or paste the key.
// Needs Node 20+ (built-in fetch and crypto). No packages to install.

import { createHash } from 'node:crypto';

const URL_ = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const APPLY = process.argv.includes('--apply');
const BUCKET = 'profile-photos';

if (!URL_ || !KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.');
  process.exit(1);
}

const headers = { apikey: KEY, Authorization: `Bearer ${KEY}` };

async function rest(path, init = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=minimal', ...(init.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path.split('?')[0]}: HTTP ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json().catch(() => null);
}

async function allPhotos() {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const page = await rest(
      `profile_photos?select=id,user_id,storage_path,thumb_path,position,content_hash&order=user_id,position&limit=1000&offset=${from}`,
    );
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

async function hashOf(path) {
  const res = await fetch(`${URL_}/storage/v1/object/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`, { headers });
  if (!res.ok) return null; // the file is missing: leave this row alone
  return createHash('sha256').update(Buffer.from(await res.arrayBuffer())).digest('hex');
}

async function removeFiles(paths) {
  if (!paths.length) return;
  const res = await fetch(`${URL_}/storage/v1/object/${BUCKET}`, {
    method: 'DELETE',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefixes: paths }),
  });
  if (!res.ok) throw new Error(`Removing files: HTTP ${res.status} ${await res.text()}`);
}

const photos = await allPhotos();
console.log(`${photos.length} photos to check${APPLY ? '' : ' (dry run: nothing will change)'}.`);

const byUser = new Map();
for (const p of photos) {
  if (!byUser.has(p.user_id)) byUser.set(p.user_id, []);
  byUser.get(p.user_id).push(p);
}

let removedRows = 0;
let removedFiles = 0;
let students = 0;
let missing = 0;

for (const [userId, list] of byUser) {
  list.sort((a, b) => a.position - b.position);
  const seen = new Map(); // hash -> kept row
  const dupes = [];
  const hashes = new Map(); // id -> hash
  for (const p of list) {
    const h = await hashOf(p.storage_path);
    if (!h) {
      missing++;
      continue;
    }
    hashes.set(p.id, h);
    if (seen.has(h)) dupes.push(p);
    else seen.set(h, p);
  }
  if (dupes.length) {
    students++;
    removedRows += dupes.length;
    const files = dupes.flatMap((d) => [d.storage_path, ...(d.thumb_path ? [d.thumb_path] : [])]);
    removedFiles += files.length;
    console.log(`student ${userId.slice(0, 8)}…: ${dupes.length} duplicate(s) at position(s) ${dupes.map((d) => d.position).join(', ')}`);
  }
  if (!APPLY) continue;

  if (dupes.length) {
    // Rows first (so nothing points at a missing file), then the files.
    await rest(`profile_photos?id=in.(${dupes.map((d) => d.id).join(',')})`, { method: 'DELETE' });
    await removeFiles(dupes.flatMap((d) => [d.storage_path, ...(d.thumb_path ? [d.thumb_path] : [])]));
    // Close the gaps, lowest first, so position 0 (the main photo) always exists and positions never collide.
    const keep = list.filter((p) => !dupes.includes(p));
    for (const [i, p] of keep.entries()) {
      if (p.position !== i) await rest(`profile_photos?id=eq.${p.id}`, { method: 'PATCH', body: JSON.stringify({ position: i }) });
    }
  }
  // Fill in the hash on the photos that stay, so the unique index guards them from now on.
  for (const p of list) {
    if (dupes.includes(p) || !hashes.has(p.id) || p.content_hash === hashes.get(p.id)) continue;
    await rest(`profile_photos?id=eq.${p.id}`, { method: 'PATCH', body: JSON.stringify({ content_hash: hashes.get(p.id) }) });
  }
}

console.log(
  `${APPLY ? 'Removed' : 'Would remove'} ${removedRows} duplicate photo row(s) and ${removedFiles} file(s) for ${students} student(s).` +
    (missing ? ` ${missing} row(s) skipped because their file is missing.` : ''),
);
if (!APPLY && removedRows) console.log('Run again with --apply to remove them.');
