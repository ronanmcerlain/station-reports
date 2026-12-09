import type { ComapClient, HistorySeries, Unit } from "../comap/client.ts";
import { counterAt, perMinute, toSeries, MIN } from "./calc.ts";
import { SIGNALS } from "./signals.ts";
import type { DayGen } from "./period.ts";

const PERTH_OFFSET_MS = 8 * 3_600_000;
const DAY_MS = 86_400_000;

/** Start of a Perth calendar day (YYYY-MM-DD) as a UTC instant. */
export function perthDayStart(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d) - PERTH_OFFSET_MS;
}

/** Perth calendar date (YYYY-MM-DD) for an instant. */
export function perthDate(ms: number): string {
  return new Date(ms + PERTH_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  return perthDate(perthDayStart(day) + n * DAY_MS + 1);
}

export interface GenRef { label: string; unitName: string }

/**
 * Fetch one Perth day for a station: each generator's 1-minute kW (rounded) and counter readings
 * at every hour boundary. Parts of the day after `now` are left null.
 */
export async function fetchStationDay(
  client: ComapClient, units: Unit[], gens: GenRef[], day: string, now = Date.now(),
): Promise<{ gens: Record<string, DayGen>; complete: boolean; as_of: string; missing: string[] }> {
  const start = perthDayStart(day), end = start + DAY_MS;
  const upto = Math.min(end, now);
  const out: Record<string, DayGen> = {};
  const missing: string[] = [];
  await Promise.all(gens.map(async (g) => {
    const unit = units.find((u) => u.name.trim() === g.unitName);
    if (!unit) { missing.push(g.unitName); return; }
    const guids = [SIGNALS.powerKw, SIGNALS.energyKwh, SIGNALS.fuelL, SIGNALS.runHours];
    const hist = (await Promise.all(guids.map((guid) =>
      client.history(unit.unitGuid, new Date(start), new Date(end + DAY_MS), [guid], { chunkDays: 1 })))).flat();
    const get = (guid: string): HistorySeries["history"] => hist.find((h) => h.valueGuid.toLowerCase() === guid.toLowerCase())?.history ?? [];
    const power = toSeries(get(SIGNALS.powerKw));
    const kw = perMinute(power, start, upto).map((v) => (v == null ? null : Math.round(v)));
    while (kw.length < 1440) kw.push(null);
    const hourly = (guid: string) => {
      const s = toSeries(get(guid));
      return Array.from({ length: 25 }, (_, h) => {
        const t = start + h * 60 * MIN;
        if (t > upto) return null;
        const r = counterAt(s, t);
        return r.exact ? r.value : null;
      });
    };
    out[g.label] = { kw, kwh: hourly(SIGNALS.energyKwh), fuel: hourly(SIGNALS.fuelL), hours: hourly(SIGNALS.runHours) };
  }));
  return { gens: out, complete: dayComplete(out, gens.map((g) => g.label), missing.length, end, now), as_of: new Date(upto).toISOString(), missing };
}

/** Share of a day's minutes with a kW value, 0–1. */
export function coverage(kw: (number | null)[] | undefined, expected = 1440): number {
  if (!kw?.length || expected <= 0) return 0;
  let c = 0; for (const v of kw) if (v != null) c++;
  return Math.min(1, c / expected);
}

/** Minimum share of a day's minutes each generator needs before the day stops being re-fetched. */
export const COMPLETE_COVERAGE = 0.95;
/** After this long, a day is kept as it is even with gaps (ComAp won't have more), and reported as a gap. */
export const GIVE_UP_MS = 7 * DAY_MS;

/**
 * A finished day is complete once every generator has a ComAp unit and at least 95% of its minutes. Days with gaps
 * are re-fetched on later runs (site links often upload late) until a week has passed, then kept as they are.
 */
export function dayComplete(gens: Record<string, DayGen>, labels: string[], missingUnits: number, dayEnd: number, now: number): boolean {
  if (now < dayEnd + 30 * MIN) return false;
  if (now >= dayEnd + GIVE_UP_MS) return true;
  return missingUnits === 0 && labels.every((l) => coverage(gens[l]?.kw) >= COMPLETE_COVERAGE);
}

/** Generators below full coverage on a stored day, e.g. ["G2 0%", "G4 61%"]. Today's unfinished minutes aren't gaps. */
export function dayGaps(d: { day: string; gens: Record<string, DayGen> }, labels: string[], now = Date.now()): string[] {
  const start = perthDayStart(d.day);
  const expected = Math.max(0, Math.min(1440, Math.floor((Math.min(now, start + DAY_MS) - start) / MIN)));
  if (!expected) return [];
  return labels.map((l) => ({ l, c: coverage(d.gens[l]?.kw?.slice(0, expected), expected) }))
    .filter((x) => x.c < COMPLETE_COVERAGE).map((x) => `${x.l} ${Math.floor(x.c * 100)}%`);
}
