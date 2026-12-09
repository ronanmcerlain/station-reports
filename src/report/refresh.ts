import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ComapClient } from "../comap/client.ts";
import { addDays, fetchStationDay, perthDate } from "./days.ts";

export interface DbStation {
  id: string; key: string; name: string; prime_factor: number; commissioned_on: string | null;
  generators: { label: string; comap_unit_name: string; kva: number; fuel_factor: number; role: string; asset: string; sort: number; active: boolean }[];
}

/** Stations to collect data for: active ones, plus drafts (so history is ready when they go live). */
export async function loadStations(sb: SupabaseClient, key?: string): Promise<DbStation[]> {
  let q = sb.from("stations").select("id, key, name, prime_factor, commissioned_on, generators(label, comap_unit_name, kva, fuel_factor, role, asset, sort, active)");
  if (key) q = q.eq("key", key);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ((data ?? []) as DbStation[])
    .map((s) => ({ ...s, generators: s.generators.filter((g) => g.active).sort((a, b) => a.sort - b.sort) }))
    .filter((s) => s.generators.length > 0);
}

/**
 * Fetch and store days that are missing or still in progress: this month so far, plus all of last month
 * (needed for the comparison and the monthly report). Most recent first, at most `maxDays` per run, so a new
 * station back-fills over a few runs.
 */
export async function refreshStations(
  admin: SupabaseClient, client: ComapClient, opts: { key?: string; maxDays?: number; now?: number } = {},
): Promise<{ station: string; fetched: string[]; pending: number; errors: string[] }[]> {
  const now = opts.now ?? Date.now();
  const today = perthDate(now);
  const firstThis = today.slice(0, 8) + "01";
  const firstPrev = perthDate(Date.parse(firstThis + "T00:00:00Z") - 86_400_000).slice(0, 8) + "01";
  const stations = await loadStations(admin, opts.key);
  const units = await client.units();
  const maxDays = opts.maxDays ?? 24;

  // Work out what each station still needs: today/unfinished days first, then history, most recent first.
  const plans = await Promise.all(stations.map(async (st) => {
    const from = st.commissioned_on && st.commissioned_on > firstPrev ? st.commissioned_on : firstPrev;
    const wanted: string[] = [];
    for (let d = today; d >= from; d = addDays(d, -1)) wanted.push(d);
    const { data: have } = await admin.from("station_days").select("day, complete, fetched_at").eq("station_id", st.id).gte("day", from);
    // Done: complete days, and earlier days with gaps fetched in the last 2 hours (they're retried for a week
    // in case the site uploads late, but not every 15 minutes).
    const yesterday = addDays(today, -1);
    const done = new Set((have ?? []).filter((r) => r.complete
      || ((r.day as string) < yesterday && r.fetched_at && now - Date.parse(r.fetched_at as string) < 2 * 3_600_000)).map((r) => r.day as string));
    return { st, todo: wanted.filter((d) => !done.has(d)), fetched: [] as string[], errors: [] as string[] };
  }));

  // Order: every station's first outstanding day (normally today), then round-robin through the rest,
  // so later stations never miss today's update while history back-fills.
  const queue: { p: (typeof plans)[number]; day: string }[] = [];
  for (let i = 0; queue.length < maxDays && plans.some((p) => p.todo.length > i); i++)
    for (const p of plans) if (p.todo[i] && queue.length < maxDays) queue.push({ p, day: p.todo[i] });

  const run = async ({ p, day }: (typeof queue)[number]) => {
    try {
      const gens = p.st.generators.map((g) => ({ label: g.label, unitName: g.comap_unit_name }));
      const r = await fetchStationDay(client, units, gens, day, now);
      if (r.missing.length) p.errors.push(`${day}: no ComAp unit named ${r.missing.join(", ")}`);
      const { error } = await admin.from("station_days").upsert(
        { station_id: p.st.id, day, gens: r.gens, complete: r.complete, as_of: r.as_of, fetched_at: new Date().toISOString() },
        { onConflict: "station_id,day" });
      if (error) p.errors.push(`${day}: ${error.message}`); else p.fetched.push(day);
    } catch (e) {
      p.errors.push(`${day}: ${(e as Error).message}`);
    }
  };
  for (let i = 0; i < queue.length; i += 3) await Promise.all(queue.slice(i, i + 3).map(run));

  return plans.map((p) => ({ station: p.st.key, fetched: p.fetched, pending: p.todo.length - p.fetched.length, errors: p.errors }));
}

/** First day of the month containing `day`, and of the month before. */
export function monthStarts(day: string) {
  const firstThis = day.slice(0, 8) + "01";
  const firstPrev = perthDate(Date.parse(firstThis + "T00:00:00Z") - 86_400_000).slice(0, 8) + "01";
  return { firstThis, firstPrev };
}
