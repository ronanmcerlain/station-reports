/**
 * Figures for any period built from stored station days (1-minute kW + hourly counters).
 * Used for the month-to-date dashboard, the same-days-last-month comparison and the monthly report.
 */
import { fleetMonth, genFromMinutes, type FleetResult, type FuelPoint, type GenResult } from "./calc.ts";

export interface DayGen { kw: (number | null)[]; kwh: (number | null)[]; fuel: (number | null)[]; hours: (number | null)[] }
export interface StationDay { day: string; gens: Record<string, DayGen>; complete: boolean; as_of: string }
export interface PeriodGen { label: string; primeKw: number; fuelFactor: number; fuelCurve?: FuelPoint[] | null }

export interface PeriodResult { gens: GenResult[]; fleet: FleetResult; minutes: number; hours: number }

/** Last non-null value in arr[0..=i]. */
function readingAtOrBefore(arr: (number | null)[], i: number): number | null {
  for (let k = Math.min(i, arr.length - 1); k >= 0; k--) if (arr[k] != null) return arr[k];
  return null;
}

/**
 * Period covering the first `minutes` minutes of the given consecutive days (which start at a Perth midnight).
 * Counters are read at the hour boundary at or before the period end, so `minutes` is best a multiple of 60.
 */
export function periodFromDays(days: StationDay[], gens: PeriodGen[], minutes: number, startMs: number): PeriodResult {
  const hours = minutes / 60;
  const perGen = gens.map((g) => {
    const kw: (number | null)[] = [];
    for (const d of days) kw.push(...(d.gens[g.label]?.kw ?? new Array(1440).fill(null)));
    kw.length = Math.min(kw.length, minutes);
    while (kw.length < minutes) kw.push(null);

    const first = days[0]?.gens[g.label];
    const endDayIdx = Math.min(days.length - 1, Math.floor(minutes / 1440));
    const endHour = Math.floor((minutes - endDayIdx * 1440) / 60);
    const endDay = days[endDayIdx]?.gens[g.label];
    const at = (key: "kwh" | "fuel" | "hours") => ({
      start: first ? readingAtOrBefore(first[key], 0) ?? first[key].find((v) => v != null) ?? null : null,
      end: endDay ? readingAtOrBefore(endDay[key], endHour) : null,
    });
    const kwh = at("kwh"), fuel = at("fuel"), hrs = at("hours");
    return genFromMinutes({
      id: g.label, primeKw: g.primeKw, fuelFactor: g.fuelFactor, fuelCurve: g.fuelCurve, minutes: kw, startMs, calHours: hours,
      kwhStart: kwh.start, kwhEnd: kwh.end, fuelStart: fuel.start, fuelEnd: fuel.end, hoursStart: hrs.start, hoursEnd: hrs.end,
    });
  });
  return { gens: perGen.map((p) => p.result), fleet: fleetMonth(perGen, hours, gens[0]?.primeKw ?? 1), minutes, hours };
}
