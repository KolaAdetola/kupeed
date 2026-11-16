import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

/** admin_batch_stats(): how the paced suggestion batches are being used. Counts only: no student is named. */
export interface BatchStats {
  days: number;
  max_batches_per_day: number;
  /** Student-days with at least one batch. */
  student_days: number;
  avg_batches_per_active_day: number | null;
  /** Of those student-days, the share that used every batch allowed. A high number means the cap is too low. */
  share_at_daily_max_pct: number | null;
  opens: number;
  batches_built: number;
  empty_total: number;
  empty_pct: number | null;
  empty_refill_wait: number;
  empty_daily_max: number;
  empty_pool: number;
  empty_pool_pct: number | null;
  per_day: { day: string; opens: number; built: number; empty_refill_wait: number; empty_daily_max: number; empty_pool: number }[];
}

export async function adminBatchStats(sb: Client, days: number, campusId: string | null): Promise<BatchStats> {
  const { data, error } = await sb.rpc('admin_batch_stats', { p_days: days, p_campus: campusId });
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  return data as BatchStats;
}
