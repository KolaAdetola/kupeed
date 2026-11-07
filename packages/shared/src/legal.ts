import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

/** The three public documents a student must accept. Their text lives in apps/student/content/legal/*.md. */
export type LegalDocument = 'terms' | 'privacy' | 'guidelines';
export type ConsentDocument = LegalDocument | 'id_processing' | 'marketing';

export const REQUIRED_DOCUMENTS: LegalDocument[] = ['terms', 'privacy', 'guidelines'];

/**
 * The current version of every document. TO PUBLISH AN UPDATE: edit the .md file, bump the version and
 * date here, and add a line for the new version in copy.legal.changes. Students who accepted an older
 * version are then shown the "We've updated our terms" screen before they can continue.
 */
export const LEGAL_VERSIONS: Record<ConsentDocument, string> = {
  terms: '1.0',
  privacy: '1.0',
  guidelines: '1.0',
  id_processing: '1.0',
  marketing: '1.0',
};

/** "Last updated" date of each public document (YYYY-MM-DD). */
export const LEGAL_UPDATED: Record<LegalDocument, string> = {
  terms: '2026-11-07',
  privacy: '2026-11-07',
  guidelines: '2026-11-07',
};

export const LEGAL_PATHS: Record<LegalDocument, string> = {
  terms: '/terms',
  privacy: '/privacy',
  guidelines: '/guidelines',
};

/** Filled into the legal text wherever it says {{OPERATOR}} or {{SUPPORT_EMAIL}}. Set both before launch. */
export const LEGAL_TOKENS = {
  OPERATOR: '[add the operating organisation’s name]',
  SUPPORT_EMAIL: '[add the support email address]',
} as const;

export interface ConsentState {
  version: string;
  granted: boolean;
}

/** Each document's most recent answer from this student. Documents never answered are absent. */
export type MyConsents = Partial<Record<ConsentDocument, ConsentState>>;

export async function getMyConsents(sb: Client): Promise<MyConsents> {
  // RLS: a student only ever reads their own rows.
  const { data, error } = await sb
    .from('consents')
    .select('document, version, granted, accepted_at')
    .order('accepted_at', { ascending: false });
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  const latest: MyConsents = {};
  for (const row of data ?? []) {
    const doc = row.document as ConsentDocument;
    if (!latest[doc]) latest[doc] = { version: row.version, granted: row.granted };
  }
  return latest;
}

/** Records an answer to each document, at the version the student is looking at right now. */
export async function recordConsents(
  sb: Client,
  userId: string,
  answers: { document: ConsentDocument; granted?: boolean }[],
): Promise<void> {
  const userAgent = typeof navigator === 'undefined' ? null : navigator.userAgent.slice(0, 500);
  const { error } = await sb.from('consents').insert(
    answers.map((a) => ({
      user_id: userId,
      document: a.document,
      version: LEGAL_VERSIONS[a.document],
      granted: a.granted ?? true,
      user_agent: userAgent,
    })),
  );
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
}

/** The required documents this student has not accepted at their current version. */
export function documentsToAccept(mine: MyConsents): LegalDocument[] {
  return REQUIRED_DOCUMENTS.filter((d) => {
    const c = mine[d];
    return !c || !c.granted || c.version !== LEGAL_VERSIONS[d];
  });
}

/** True if they accepted at least one required document before: this is an update, not a first time. */
export function hasAcceptedBefore(mine: MyConsents): boolean {
  return REQUIRED_DOCUMENTS.some((d) => mine[d]?.granted);
}
