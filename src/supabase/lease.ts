import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Run fn only if no one else holds the named lease (see migration 0015). The lease expires on its own after
 * `seconds`, so a run Vercel stops part-way never blocks the next one for long. Returns null when busy.
 */
export async function withLease<T>(admin: SupabaseClient, name: string, seconds: number, fn: () => Promise<T>): Promise<{ value: T } | null> {
  const { data: holder, error } = await admin.rpc("try_lease", { p_name: name, p_seconds: seconds });
  if (error) throw new Error(`Couldn't take the ${name} lock: ${error.message}`);
  if (!holder) return null;
  try { return { value: await fn() }; }
  finally { await admin.rpc("release_lease", { p_name: name, p_holder: holder }); }
}
