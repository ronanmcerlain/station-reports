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
  /** Data-quality notes: counter resets skipped, gaps filled from telemetry, estimate scaling. */
  notes?: string[];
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

/** Share of the curve's highest litres per hour kept as a minimum burn for a running set (idle fuel). */
export const IDLE_BURN_SHARE = 0.03;

/**
 * Prepare an L/h curve once: drop invalid points, merge duplicate load % (averaged), sort.
 * Returns a function giving litres per hour at a % of prime: straight-line interpolation, extended along the end
 * segments below the lowest and above the highest point, and never below an idle burn of 3% of the curve's
 * highest L/h (a running engine always burns fuel). Null when the curve has no usable points.
 */
export function lphCurve(curve: FuelPoint[]): ((pct: number) => number) | null {
  const byPct = new Map<number, number[]>();
  for (const p of curve) if (Number.isFinite(p.pct) && p.pct >= 0 && p.lph != null && Number.isFinite(p.lph) && p.lph > 0)
    (byPct.get(p.pct) ?? byPct.set(p.pct, []).get(p.pct)!).push(p.lph);
  const c = [...byPct].map(([pct, v]) => ({ pct, lph: v.reduce((a, b) => a + b, 0) / v.length })).sort((a, b) => a.pct - b.pct);
  if (!c.length) return null;
  const floor = Math.max(...c.map((p) => p.lph)) * IDLE_BURN_SHARE;
  if (c.length === 1) { const { pct: p0, lph: l0 } = c[0]; return (pct) => Math.max(floor, p0 > 0 ? (l0 * pct) / p0 : l0); }
  return (pct) => {
    let i = 1;
    while (i < c.length - 1 && pct > c[i].pct) i++;
    const a = c[i - 1], b = c[i];
    return Math.max(floor, a.lph + ((pct - a.pct) / (b.pct - a.pct)) * (b.lph - a.lph));
  };
}

/** Litres per hour at a given % of prime (see lphCurve). */
export function litresPerHourAt(curve: FuelPoint[], pct: number): number | null {
  const f = lphCurve(curve);
  return f ? f(pct) : null;
}

/** kWh/L at a given % of prime, by straight-line interpolation of the curve (flat beyond its ends). */
export function efficiencyAt(curve: FuelPoint[], pct: number): number | null {
  const c = curve.filter((p) => Number.isFinite(p.pct) && (p.kwhPerL ?? 0) > 0).sort((a, b) => a.pct - b.pct)
    .filter((p, i, a) => i === 0 || p.pct !== a[i - 1].pct) as { pct: number; kwhPerL: number }[];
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
  /** Totals already worked out from the counters (resets and gaps handled); used instead of end minus start. */
  totals?: { kwh: number | null; fuel: number | null; hours: number | null; exact: boolean; notes: string[] };
}

/** Generator figures from a 1-minute kW series and counter readings at the period start and end. */
export function genFromMinutes(g: MinutesInput): { result: GenResult; minutes: (number | null)[] } {
  const diff = (a: number | null, b: number | null) => (a == null || b == null ? null : b - a);
  const notes = [...(g.totals?.notes ?? [])];
  const kwh = g.totals ? g.totals.kwh : diff(g.kwhStart, g.kwhEnd);
  const runHours = g.totals ? g.totals.hours : diff(g.hoursStart, g.hoursEnd);
  const estimate = !!g.fuelCurve?.length && g.primeKw > 0;
  let fuelL: number | null;
  if (estimate) {
    let litres = 0, telemetryKwh = 0, telemetryRunMin = 0;
    const lph = lphCurve(g.fuelCurve!);
    for (const m of g.minutes) {
      if (m == null || m <= RUNNING_KW) continue;
      telemetryKwh += m / 60; telemetryRunMin++;
      const pct = (m / g.primeKw) * 100;
      if (lph) litres += lph(pct) / 60;
      else { const eff = efficiencyAt(g.fuelCurve!, pct); if (eff) litres += m / 60 / eff; }
    }
    // Telemetry gaps leave minutes out of the estimate, but the kWh counter still counts them. When the set ran
    // noticeably longer than the telemetry shows, scale the estimate up by counter kWh over telemetry kWh.
    if (kwh != null && runHours != null && telemetryKwh > 0 && telemetryRunMin / 60 < runHours * 0.98) {
      const k = Math.min(5, Math.max(1, kwh / telemetryKwh));
      if (k > 1.005) { litres *= k; notes.push(`fuel estimate scaled ×${k.toFixed(2)} for telemetry gaps`); }
    }
    fuelL = litres;
  } else {
    const fuelRaw = g.totals ? g.totals.fuel : diff(g.fuelStart, g.fuelEnd);
    fuelL = fuelRaw == null ? null : fuelRaw * (g.fuelFactor ?? 1);
  }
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
      counters: { kwhStart: g.kwhStart, kwhEnd: g.kwhEnd, fuelStart: g.fuelStart, fuelEnd: g.fuelEnd, hoursStart: g.hoursStart, hoursEnd: g.hoursEnd, exact: g.totals?.exact ?? true },
      runHours, kwh, fuelL, avgKw,
      avgPctPrime: avgKw == null || !(g.primeKw > 0) ? null : (avgKw / g.primeKw) * 100,
      maxKw, minKw10, minKw10At,
      utilPct: runHours == null ? null : (runHours / g.calHours) * 100,
      kwhPerL: kwh != null && fuelL ? kwh / fuelL : null,
      bandHours: bands.map((b) => Math.round(b * 10) / 10),
      telemetryRunHours: Math.round((runMin / 60) * 10) / 10,
      powerCoveragePct: minutes.length ? (covered / minutes.length) * 100 : 0,
      fuelEstimated: estimate,
      notes,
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
  /** Sets that produced energy but have no fuel figure (left out of efficiency and intensity; emissions understated). */
  fuelMissingSets?: string[];
  scope1T: number; scope3T: number; intensityKgPerMWh: number | null;
  daily: { day: number; hours: number; avgKw: number | null; peakKw: number | null; minKw: number | null }[];
}

export const NGA = { scope1PerL: 0.00271, scope3PerL: 0.000668 }; // t CO2-e per litre (NGA Factors 2026)

/**
 * Station totals. Efficiency and emissions intensity use only sets whose energy and fuel are both known (sets with
 * no fuel figure are listed in fuelMissingSets). % of prime is weighted by each set's rating and run hours.
 * Site load (peak, P95, minimum, daily figures) uses only minutes where every set with telemetry has a value,
 * so a gap on one set doesn't read as a load drop. Minimum site load is the lowest steady 10-minute average.
 */
export function fleetMonth(gens: { result: GenResult; minutes: (number | null)[] }[], calHours: number): FleetResult {
  const sum = (k: "kwh" | "runHours" | "fuelL") => gens.reduce((a, g) => a + (g.result[k] ?? 0), 0);
  const kwh = sum("kwh"), runHours = sum("runHours"), fuelL = sum("fuelL");
  const withFuel = gens.filter((g) => g.result.kwh != null && g.result.fuelL != null);
  const kwhWithFuel = withFuel.reduce((a, g) => a + (g.result.kwh as number), 0);
  const fuelMissingSets = gens.filter((g) => g.result.fuelL == null && (g.result.kwh ?? 0) > 0).map((g) => g.result.id);
  const rated = gens.filter((g) => g.result.primeKw > 0 && (g.result.runHours ?? 0) > 0 && g.result.kwh != null);
  const ratedKwh = rated.reduce((a, g) => a + (g.result.kwh as number), 0);
  const primeKwh = rated.reduce((a, g) => a + g.result.primeKw * (g.result.runHours as number), 0);

  const n = gens[0]?.minutes.length ?? 0;
  const reporting = gens.filter((g) => g.result.powerCoveragePct > 0);
  const siteAt: (number | null)[] = new Array(n).fill(null); // null: incomplete minute; 0: nothing running
  const opPerDay = new Map<number, number>();
  let opMin = 0;
  for (let i = 0; i < n; i++) {
    let s = 0, any = false, complete = true;
    for (const g of gens) { const m = g.minutes[i]; if (m != null && m > RUNNING_KW) { s += m; any = true; } }
    for (const g of reporting) if (g.minutes[i] == null) { complete = false; break; }
    if (any) { opMin++; const d = Math.floor(i / 1440) + 1; opPerDay.set(d, (opPerDay.get(d) ?? 0) + 1); }
    if (complete) siteAt[i] = s;
  }
  const site: number[] = [];
  const dayAgg = new Map<number, number[]>();
  siteAt.forEach((s, i) => { if (s != null && s > 0) { site.push(s); const d = Math.floor(i / 1440) + 1; (dayAgg.get(d) ?? dayAgg.set(d, []).get(d)!).push(s); } });
  // Lowest steady 10-minute average: complete, operating minutes for the window and 10 minutes either side.
  const on = (k: number) => k >= 0 && k < n && siteAt[k] != null && (siteAt[k] as number) > 0;
  let minSiteKw: number | null = null;
  for (let i = 0; i + 10 <= n; i += 10) {
    let steady = true;
    for (let k = i - 10; k < i + 20 && steady; k++) steady = on(k);
    if (!steady) continue;
    let t = 0; for (let k = i; k < i + 10; k++) t += siteAt[k] as number;
    if (minSiteKw == null || t / 10 < minSiteKw) minSiteKw = t / 10;
  }
  if (minSiteKw == null && site.length) minSiteKw = site.reduce((a, b) => (b < a ? b : a), Infinity); // no steady window (short or broken running)

  const sorted = [...site].sort((a, b) => a - b);
  // Peak: a minute missing a set can only under-read the load, so every minute counts (minimum, P95 and averages
  // use complete minutes only, since there a missing set would read low).
  let peakSiteKw: number | null = null;
  const peakPerDay = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (const g of gens) { const m = g.minutes[i]; if (m != null && m > RUNNING_KW) s += m; }
    if (s > 0) { if (peakSiteKw == null || s > peakSiteKw) peakSiteKw = s; const d = Math.floor(i / 1440) + 1; if (s > (peakPerDay.get(d) ?? 0)) peakPerDay.set(d, s); }
  }
  const opHours = opMin / 60;
  const days = Math.ceil(n / 1440);
  const scope1T = fuelL * NGA.scope1PerL, scope3T = fuelL * NGA.scope3PerL;
  const scope1Known = withFuel.reduce((a, g) => a + (g.result.fuelL as number), 0) * NGA.scope1PerL;
  const avgKwRunning = runHours ? kwh / runHours : null;
  return {
    calHours, kwh, runHours, fuelL,
    utilPct: gens.length ? (runHours / (calHours * gens.length)) * 100 : 0,
    kwhPerL: fuelL > 0 && kwhWithFuel > 0 ? kwhWithFuel / withFuel.reduce((a, g) => a + (g.result.fuelL as number), 0) : null,
    avgKwRunning,
    avgPctPrime: primeKwh > 0 ? (ratedKwh / primeKwh) * 100 : null,
    opHours: Math.round(opHours * 10) / 10,
    avgSiteKw: opHours ? kwh / opHours : null,
    peakSiteKw,
    p95SiteKw: percentile(sorted, 95),
    minSiteKw,
    bandHours: [0, 1, 2, 3, 4].map((i) => Math.round(gens.reduce((a, g) => a + g.result.bandHours[i], 0) * 10) / 10),
    fuelEstimatedSets: gens.filter((g) => g.result.fuelEstimated).length,
    fuelMissingSets,
    scope1T, scope3T,
    intensityKgPerMWh: kwhWithFuel ? (scope1Known * 1e6) / kwhWithFuel : null,
    daily: Array.from({ length: days }, (_, k) => {
      const v = dayAgg.get(k + 1) ?? [];
      return {
        day: k + 1,
        hours: Math.round(((opPerDay.get(k + 1) ?? 0) / 60) * 10) / 10,
        avgKw: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null,
        peakKw: peakPerDay.get(k + 1) ?? null,
        minKw: v.length ? Math.min(...v) : null,
      };
    }),
  };
}
