import type { ComapClient, HistorySeries, HistoryStats, Unit } from "../comap/client.ts";
import { SIGNALS } from "./signals.ts";
import { fleetMonth, genMonth, perthMonth, toSeries, type FleetResult, type GenResult } from "./calc.ts";
import type { StationConfig } from "./stations.ts";

export interface MonthImport {
  station: string;
  year: number;
  month: number;
  generated: string;
  warnings: string[];
  gens: (GenResult & { asset: string; unitName: string; kva: number; role: string; fetch: { requests: number; points: Record<string, number>; maxPage: Record<string, number> } })[];
  fleet: FleetResult | null;
}

/** Pull one month of ComAp history for a station and calculate the report figures. */
export async function importMonth(client: ComapClient, st: StationConfig, year: number, month: number, units?: Unit[]): Promise<MonthImport> {
  const { start, end, hours } = perthMonth(year, month);
  const warnings: string[] = [];
  const allUnits = units ?? (await client.units());
  // Fetch a day either side so counter readings at the boundaries are available.
  const from = new Date(start.getTime() - 7 * 86_400_000); // stopped sets log rarely
  const to = new Date(end.getTime() + 86_400_000);
  const guids = [SIGNALS.powerKw, SIGNALS.energyKwh, SIGNALS.fuelL, SIGNALS.runHours];

  const perGen = await Promise.all(
    st.gens.map(async (g) => {
      const unit = allUnits.find((u) => u.name.trim() === g.unitName);
      if (!unit) { warnings.push(`${g.id}: no ComAp unit named "${g.unitName}".`); return null; }
      const stats: HistoryStats = { requests: 0, pages: {} };
      // Signals in parallel (each paged by day) to stay well inside the server time limit.
      const hist = (await Promise.all(guids.map((g1) => client.history(unit.unitGuid, from, to, [g1], { chunkDays: 1, stats })))).flat();
      const names: Record<string, string> = Object.fromEntries(Object.entries(SIGNALS).map(([k, v]) => [v, k]));
      const fetchInfo = {
        requests: stats.requests,
        points: Object.fromEntries(Object.entries(stats.pages).map(([g, p]) => [names[g] ?? g, p.reduce((a, b) => a + b, 0)])),
        maxPage: Object.fromEntries(Object.entries(stats.pages).map(([g, p]) => [names[g] ?? g, Math.max(0, ...p)])),
      };
      const get = (guid: string): HistorySeries["history"] => hist.find((h) => h.valueGuid.toLowerCase() === guid.toLowerCase())?.history ?? [];
      const primeKw = g.kva * st.primeFactor;
      const r = genMonth(
        { id: g.id, primeKw, fuelFactor: g.fuelFactor, kwh: toSeries(get(SIGNALS.energyKwh)), fuel: toSeries(get(SIGNALS.fuelL)), runHours: toSeries(get(SIGNALS.runHours)), power: toSeries(get(SIGNALS.powerKw)) },
        start.getTime(), end.getTime(), hours,
      );
      if (!r.result.counters.exact) warnings.push(`${g.id}: a counter had no reading at or before the start of the month; the first later reading was used.`);
      const rh = r.result.runHours, tr = r.result.telemetryRunHours;
      if (rh != null && rh > 1 && tr < rh * 0.95)
        warnings.push(`${g.id}: logged running time (${tr} h) is ${(100 - (tr / rh) * 100).toFixed(1)}% short of the engine-hour counter (${rh.toFixed(1)} h). Load bands may be understated.`);
      if (r.result.kwh == null || r.result.fuelL == null || r.result.runHours == null) warnings.push(`${g.id}: a counter is missing for this month.`);
      return { ...r, meta: { asset: g.asset, unitName: g.unitName, kva: g.kva, role: g.role, fetch: fetchInfo } };
    }),
  );
  const ok = perGen.filter((x): x is NonNullable<typeof x> => x != null);
  return {
    station: st.key, year, month, generated: new Date().toISOString(), warnings,
    gens: ok.map((x) => ({ ...x.result, ...x.meta })),
    fleet: ok.length ? fleetMonth(ok, hours, st.gens[0].kva * st.primeFactor) : null,
  };
}
