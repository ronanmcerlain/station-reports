/**
 * Monthly calculations from ComAp history.
 *
 * ComAp history is change-based: each entry holds a value over [validFrom, validTo).
 * Counters (kWh, fuel, run hours) give monthly totals as end minus start.
 * Generator P is expanded to a 1-minute series for loading, bands and site load.
 */
import type { HistoryEntry } from "../comap/client.ts";

export const MIN = 60_000;
const PERTH_OFFSET_MS = 8 * 3_600_000; // AWST, no daylight saving

/** [start, end) of a calendar month in Perth time, as UTC instants. month is 1-12. */
export function perthMonth(year: number, month: number): { start: Date; end: Date; hours: number } {
  const start = new Date(Date.UTC(year, month - 1, 1) - PERTH_OFFSET_MS);
  const end = new Date(Date.UTC(year, month, 1) - PERTH_OFFSET_MS);
  return { start, end, hours: (end.getTime() - start.getTime()) / 3_600_000 };
}

export interface Series { t0: number[]; t1: number[]; v: number[] } // parallel arrays, sorted by t0

export function toSeries(h: HistoryEntry[]): Series {
  const rows = h
    .map((e) => ({ t0: Date.parse(e.validFrom), t1: Date.parse(e.validTo), v: Number.parseFloat(String(e.value)) }))
    .filter((r) => Number.isFinite(r.t0) && Number.isFinite(r.v))
    .sort((a, b) => a.t0 - b.t0);
  return { t0: rows.map((r) => r.t0), t1: rows.map((r) => (Number.isFinite(r.t1) ? r.t1 : r.t0 + MIN)), v: rows.map((r) => r.v) };
}

/** Index of the last entry with t0 <= t, or -1. */
function lastAtOrBefore(s: Series, t: number): number {
  let lo = 0, hi = s.t0.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (s.t0[mid] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

/** Counter reading at instant t: the value in force then. Falls back to the first later reading (flagged). */
export function counterAt(s: Series, t: number): { value: number | null; exact: boolean } {
  const i = lastAtOrBefore(s, t);
  if (i >= 0) return { value: s.v[i], exact: true };
  return s.v.length ? { value: s.v[0], exact: false } : { value: null, exact: false };
}

/**
 * 1-minute values over [start, end). ComAp logs on change, so a value is carried forward
 * across gaps of up to maxGapMin minutes after its validTo. Longer gaps stay null.
 */
export function perMinute(s: Series, start: number, end: number, maxGapMin = 15): (number | null)[] {
  const n = Math.round((end - start) / MIN);
  const out: (number | null)[] = new Array(n).fill(null);
  let j = Math.max(0, lastAtOrBefore(s, start));
  for (let i = 0; i < n; i++) {
    const t = start + i * MIN;
    while (j + 1 < s.t0.length && s.t0[j + 1] <= t) j++;
    if (s.t0.length && s.t0[j] <= t && t < s.t1[j] + maxGapMin * MIN) out[i] = s.v[j];
  }
  return out;
}

export function percentile(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export interface GenInput {
  id: string;
  primeKw: number;
  fuelFactor?: number;
  kwh: Series;
  fuel: Series;
  runHours: Series;
  power: Series;
}

export interface GenResult {
  id: string;
  primeKw: number;
  counters: { kwhStart: number | null; kwhEnd: number | null; fuelStart: number | null; fuelEnd: number | null; hoursStart: number | null; hoursEnd: number | null; exact: boolean };
  runHours: number | null;
  kwh: number | null;
  fuelL: number | null;
  avgKw: number | null;
  avgPctPrime: number | null;
  maxKw: number | null;
  minKw10: number | null;
  minKw10At: string | null; // start of the lowest 10-minute window
  utilPct: number | null;
  kwhPerL: number | null;
  bandHours: number[]; // <20, 20-30, 30-70, 70-100, >100 % of prime
  telemetryRunHours: number;
  powerCoveragePct: number;
  /** Fuel estimated from load (no fuel meter). */
  fuelEstimated?: boolean;
}

const RUNNING_KW = 1;

export function genMonth(g: GenInput, start: number, end: number, calHours: number): { result: GenResult; minutes: (number | null)[] } {
  const ks = counterAt(g.kwh, start), ke = counterAt(g.kwh, end);
  const fs = counterAt(g.fuel, start), fe = counterAt(g.fuel, end);
  const hs = counterAt(g.runHours, start), he = counterAt(g.runHours, end);
  const r = genFromMinutes({
    id: g.id, primeKw: g.primeKw, fuelFactor: g.fuelFactor, minutes: perMinute(g.power, start, end), startMs: start, calHours,
    kwhStart: ks.value, kwhEnd: ke.value, fuelStart: fs.value, fuelEnd: fe.value, hoursStart: hs.value, hoursEnd: he.value,
  });
  r.result.counters.exact = ks.exact && fs.exact && hs.exact;
  return r;
}

/** A fuel curve point: % of prime load with either litres per hour (from spec sheets) or kWh/L. */
export interface FuelPoint { pct: number; lph?: number; kwhPerL?: number }

/**
 * Litres per hour at a given % of prime, from L/h points: straight-line interpolation, extended along the end
 * segments below the lowest and above the highest point (so light-load running keeps an idle burn), never below 0.
 */
export function litresPerHourAt(curve: FuelPoint[], pct: number): number | null {
  const c = curve.filter((p) => p.lph != null && p.lph > 0).sort((a, b) => a.pct - b.pct) as { pct: number; lph: number }[];
  if (!c.length) return null;
  if (c.length === 1) return (c[0].lph * pct) / c[0].pct;
  let i = 1;
  while (i < c.length - 1 && pct > c[i].pct) i++;
  const a = c[i - 1], b = c[i];
  return Math.max(0, a.lph + ((pct - a.pct) / (b.pct - a.pct)) * (b.lph - a.lph));
}

/** kWh/L at a given % of prime, by straight-line interpolation of the curve (flat beyond its ends). */
export function efficiencyAt(curve: FuelPoint[], pct: number): number | null {
  const c = curve.filter((p) => (p.kwhPerL ?? 0) > 0).sort((a, b) => a.pct - b.pct) as { pct: number; kwhPerL: number }[];
  if (!c.length) return null;
  if (pct <= c[0].pct) return c[0].kwhPerL;
  for (let i = 1; i < c.length; i++) if (pct <= c[i].pct) {
    const a = c[i - 1], b = c[i];
    return a.kwhPerL + ((pct - a.pct) / (b.pct - a.pct)) * (b.kwhPerL - a.kwhPerL);
  }
  return c[c.length - 1].kwhPerL;
}

export interface MinutesInput {
  id: string; primeKw: number; fuelFactor?: number;
  /** When set, fuel is estimated from each minute's load with this curve instead of the fuel counter. */
  fuelCurve?: FuelPoint[] | null;
  minutes: (number | null)[]; startMs: number; calHours: number;
  kwhStart: number | null; kwhEnd: number | null; fuelStart: number | null; fuelEnd: number | null; hoursStart: number | null; hoursEnd: number | null;
}

/** Generator figures from a 1-minute kW series and counter readings at the period start and end. */
export function genFromMinutes(g: MinutesInput): { result: GenResult; minutes: (number | null)[] } {
  const diff = (a: number | null, b: number | null) => (a == null || b == null ? null : b - a);
  const kwh = diff(g.kwhStart, g.kwhEnd);
  const estimate = !!g.fuelCurve?.length && g.primeKw > 0;
  let fuelL: number | null;
  if (estimate) {
    let litres = 0;
    const byLph = g.fuelCurve!.some((p) => p.lph != null);
    for (const m of g.minutes) {
      if (m == null || m <= RUNNING_KW) continue;
      const pct = (m / g.primeKw) * 100;
      if (byLph) litres += (litresPerHourAt(g.fuelCurve!, pct) ?? 0) / 60;
      else { const eff = efficiencyAt(g.fuelCurve!, pct); if (eff) litres += m / 60 / eff; }
    }
    fuelL = litres;
  } else {
    const fuelRaw = diff(g.fuelStart, g.fuelEnd);
    fuelL = fuelRaw == null ? null : fuelRaw * (g.fuelFactor ?? 1);
  }
  const runHours = diff(g.hoursStart, g.hoursEnd);
  const minutes = g.minutes;
  const covered = minutes.filter((m) => m != null).length;
  const bands = [0, 0, 0, 0, 0];
  let maxKw: number | null = null, runMin = 0;
  minutes.forEach((m) => {
    if (m == null || m <= RUNNING_KW) return;
    runMin++;
    if (maxKw == null || m > maxKw) maxKw = m;
    if (!(g.primeKw > 0)) return; // rating not set yet: no load bands
    const pct = (m / g.primeKw) * 100;
    bands[pct < 20 ? 0 : pct < 30 ? 1 : pct <= 70 ? 2 : pct <= 100 ? 3 : 4] += 1 / 60;
  });

  // Lowest 10-minute average across windows where the set ran for all 10 minutes, and also for
  // the 10 minutes either side, so loading after a start and unloading before a stop are left out.
  const running = (k: number) => k >= 0 && k < minutes.length && minutes[k] != null && (minutes[k] as number) > RUNNING_KW;
  let minKw10: number | null = null, minKw10At: string | null = null;
  for (let i = 0; i + 10 <= minutes.length; i += 10) {
    const w = minutes.slice(i, i + 10);
    let steady = true;
    for (let k = i - 10; k < i + 20 && steady; k++) steady = running(k);
    if (steady) {
      const avg = (w as number[]).reduce((a, b) => a + b, 0) / 10;
      if (minKw10 == null || avg < minKw10) { minKw10 = avg; minKw10At = new Date(g.startMs + i * MIN).toISOString(); }
    }
  }

  const avgKw = kwh != null && runHours ? kwh / runHours : null;
  return {
    minutes,
    result: {
      id: g.id,
      primeKw: g.primeKw,
      counters: { kwhStart: g.kwhStart, kwhEnd: g.kwhEnd, fuelStart: g.fuelStart, fuelEnd: g.fuelEnd, hoursStart: g.hoursStart, hoursEnd: g.hoursEnd, exact: true },
      runHours, kwh, fuelL, avgKw,
      avgPctPrime: avgKw == null || !(g.primeKw > 0) ? null : (avgKw / g.primeKw) * 100,
      maxKw, minKw10, minKw10At,
      utilPct: runHours == null ? null : (runHours / g.calHours) * 100,
      kwhPerL: kwh != null && fuelL ? kwh / fuelL : null,
      bandHours: bands.map((b) => Math.round(b * 10) / 10),
      telemetryRunHours: Math.round((runMin / 60) * 10) / 10,
      powerCoveragePct: minutes.length ? (covered / minutes.length) * 100 : 0,
      fuelEstimated: estimate,
    },
  };
}

export interface FleetResult {
  calHours: number;
  kwh: number; runHours: number; fuelL: number;
  utilPct: number; kwhPerL: number | null; avgKwRunning: number | null; avgPctPrime: number | null;
  opHours: number; avgSiteKw: number | null; peakSiteKw: number | null; p95SiteKw: number | null; minSiteKw: number | null;
  bandHours: number[];
  /** Number of sets whose fuel was estimated from load. */
  fuelEstimatedSets: number;
  scope1T: number; scope3T: number; intensityKgPerMWh: number | null;
  daily: { day: number; hours: number; avgKw: number | null; peakKw: number | null; minKw: number | null }[];
}

export const NGA = { scope1PerL: 0.00271, scope3PerL: 0.000668 }; // t CO2-e per litre (NGA Factors 2026)

export function fleetMonth(gens: { result: GenResult; minutes: (number | null)[] }[], calHours: number, primeKw: number): FleetResult {
  const sum = (k: "kwh" | "runHours" | "fuelL") => gens.reduce((a, g) => a + (g.result[k] ?? 0), 0);
  const kwh = sum("kwh"), runHours = sum("runHours"), fuelL = sum("fuelL");
  const n = gens[0]?.minutes.length ?? 0;
  const site: number[] = [];
  const dayAgg = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (const g of gens) { const m = g.minutes[i]; if (m != null && m > RUNNING_KW) s += m; }
    if (s > 0) {
      site.push(s);
      const day = Math.floor(i / 1440) + 1;
      (dayAgg.get(day) ?? dayAgg.set(day, []).get(day)!).push(s);
    }
  }
  const sorted = [...site].sort((a, b) => a - b);
  const opHours = site.length / 60;
  const days = Math.ceil(n / 1440);
  const scope1T = fuelL * NGA.scope1PerL, scope3T = fuelL * NGA.scope3PerL;
  const avgKwRunning = runHours ? kwh / runHours : null;
  return {
    calHours, kwh, runHours, fuelL,
    utilPct: (runHours / (calHours * gens.length)) * 100,
    kwhPerL: fuelL ? kwh / fuelL : null,
    avgKwRunning,
    avgPctPrime: avgKwRunning == null || !(primeKw > 0) ? null : (avgKwRunning / primeKw) * 100,
    opHours: Math.round(opHours * 10) / 10,
    avgSiteKw: opHours ? kwh / opHours : null,
    peakSiteKw: sorted.length ? sorted[sorted.length - 1] : null,
    p95SiteKw: percentile(sorted, 95),
    minSiteKw: sorted.length ? sorted[0] : null,
    bandHours: [0, 1, 2, 3, 4].map((i) => Math.round(gens.reduce((a, g) => a + g.result.bandHours[i], 0) * 10) / 10),
    fuelEstimatedSets: gens.filter((g) => g.result.fuelEstimated).length,
    scope1T, scope3T,
    intensityKgPerMWh: kwh ? (scope1T * 1e6) / kwh : null,
    daily: Array.from({ length: days }, (_, k) => {
      const v = dayAgg.get(k + 1) ?? [];
      return {
        day: k + 1,
        hours: Math.round((v.length / 60) * 10) / 10,
        avgKw: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null,
        peakKw: v.length ? Math.max(...v) : null,
        minKw: v.length ? Math.min(...v) : null,
      };
    }),
  };
}
