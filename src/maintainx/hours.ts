import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MaintainxClient } from "./client.ts";

/** Latest ComAp engine-hour reading for each generator, from stored station days. */
export async function latestHours(admin: SupabaseClient, genIds?: string[]) {
  let q = admin.from("generators").select("id, label, station_id, maintainx_meter_id, maintainx_sync_hours, active").eq("active", true);
  if (genIds) q = q.in("id", genIds);
  const { data: gens } = await q;
  const stationIds = [...new Set((gens ?? []).map((g) => g.station_id as string))];
  const out = new Map<string, { value: number; at: string } | null>();
  await Promise.all(stationIds.map(async (sid) => {
    const { data: days } = await admin.from("station_days").select("day, gens, as_of").eq("station_id", sid).order("day", { ascending: false }).limit(3);
    for (const g of (gens ?? []).filter((x) => x.station_id === sid)) {
      let found: { value: number; at: string } | null = null;
      for (const d of days ?? []) {
        const arr = ((d.gens as Record<string, { hours?: (number | null)[] }>)[g.label]?.hours ?? []);
        for (let h = arr.length - 1; h >= 0; h--) if (arr[h] != null) {
          const at = new Date(Date.parse(`${d.day}T00:00:00+08:00`) + h * 3_600_000);
          found = { value: arr[h] as number, at: new Date(Math.min(at.getTime(), Date.parse(d.as_of as string))).toISOString() }; break;
        }
        if (found) break;
      }
      out.set(g.id as string, found);
    }
  }));
  return { gens: gens ?? [], hours: out };
}

/**
 * Send ComAp engine hours to MaintainX for generators with sync turned on. Never sends a reading lower than
 * MaintainX's last one (that would upset PM triggers); those are reported as skipped instead.
 */
export async function syncHours(admin: SupabaseClient, mx: MaintainxClient) {
  const { gens, hours } = await latestHours(admin);
  const todo = gens.filter((g) => g.maintainx_sync_hours && g.maintainx_meter_id);
  const readings: { meterId: number; value: number; readingDate: string }[] = [];
  const skipped: { generator: string; reason: string }[] = [];
  for (const g of todo) {
    const h = hours.get(g.id as string);
    if (!h) { skipped.push({ generator: g.id as string, reason: "no ComAp hours stored" }); continue; }
    // Fail closed: if MaintainX's last reading can't be read, we can't prove the new one isn't lower, so skip.
    let last: Awaited<ReturnType<MaintainxClient["lastReading"]>>;
    try { last = await mx.lastReading(Number(g.maintainx_meter_id)); }
    catch (e) { skipped.push({ generator: g.id as string, reason: `couldn't read MaintainX's last reading: ${(e as Error).message.slice(0, 120)}` }); continue; }
    if (last && last.value > h.value + 0.05) { skipped.push({ generator: g.id as string, reason: `MaintainX ${last.value} is above ComAp ${h.value}` }); continue; }
    if (last && Math.abs(last.value - h.value) < 0.05) continue; // unchanged
    readings.push({ meterId: Number(g.maintainx_meter_id), value: Math.round(h.value * 10) / 10, readingDate: h.at });
  }
  const sent = readings.length ? await mx.postReadings(readings) : 0;
  return { sent, skipped, considered: todo.length };
}
