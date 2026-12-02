import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ComapClient } from "../comap/client.ts";
import { addDays, fetchStationDay, perthDate } from "./days.ts";

export interface DbStation {
  id: string; key: string; name: string; prime_factor: number; commissioned_on: string | null;
  generators: { label: string; comap_unit_name: string; kva: number; fuel_factor: number; role: string; asset: string; sort: number; active: boolean }[];
}

export async function loadStations(sb: SupabaseClient, key?: string): Promise<DbStation[]> {
  let q = sb.from("stations").select("id, key, name, prime_factor, commissioned_on, generators(label, comap_unit_name, kva, fuel_factor, role, asset, sort, active)").eq("active", true);
  if (key) q = q.eq("key", key);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ((data ?? []) as DbStation[]).map((s) => ({ ...s, generators: s.generators.filter((g) => g.active).sort((a, b) => a.sort - b.sort) }));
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
  const budget = { left: opts.maxDays ?? 24 };
  const results = [];

  for (const st of stations) {
    const from = st.commissioned_on && st.commissioned_on > firstPrev ? st.commissioned_on : firstPrev;
    const wanted: string[] = [];
    for (let d = today; d >= from; d = addDays(d, -1)) wanted.push(d);
    const { data: have } = await admin.from("station_days").select("day, complete").eq("station_id", st.id).gte("day", from);
    const done = new Set((have ?? []).filter((r) => r.complete).map((r) => r.day as string));
    const todo = wanted.filter((d) => !done.has(d));
    const fetched: string[] = [], errors: string[] = [];
    const gens = st.generators.map((g) => ({ label: g.label, unitName: g.comap_unit_name }));
    while (todo.length && budget.left > 0) {
      const batch = todo.splice(0, Math.min(3, budget.left));
      budget.left -= batch.length;
      await Promise.all(batch.map(async (day) => {
        try {
          const r = await fetchStationDay(client, units, gens, day, now);
          if (r.missing.length) errors.push(`${day}: no ComAp unit named ${r.missing.join(", ")}`);
          const { error } = await admin.from("station_days").upsert(
            { station_id: st.id, day, gens: r.gens, complete: r.complete, as_of: r.as_of, fetched_at: new Date().toISOString() },
            { onConflict: "station_id,day" });
          if (error) errors.push(`${day}: ${error.message}`); else fetched.push(day);
        } catch (e) {
          errors.push(`${day}: ${(e as Error).message}`);
        }
      }));
    }
    results.push({ station: st.key, fetched, pending: todo.length, errors });
  }
  return results;
}

/** First day of the month containing `day`, and of the month before. */
export function monthStarts(day: string) {
  const firstThis = day.slice(0, 8) + "01";
  const firstPrev = perthDate(Date.parse(firstThis + "T00:00:00Z") - 86_400_000).slice(0, 8) + "01";
  return { firstThis, firstPrev };
}
