/**
 * Figures for any period built from stored station days (1-minute kW + hourly counters).
 * Used for the month-to-date dashboard, the same-days-last-month comparison and the monthly report.
 */
import { fleetMonth, genFromMinutes, type FleetResult, type FuelPoint, type GenResult } from "./calc.ts";

export interface DayGen { kw: (number | null)[]; kwh: (number | null)[]; fuel: (number | null)[]; hours: (number | null)[] }
export interface StationDay { day: string; gens: Record<string, DayGen>; complete: boolean; as_of: string }
export interface PeriodGen { label: string; primeKw: number; fuelFactor: number; fuelCurve?: FuelPoint[] | null }

export interface PeriodResult { gens: GenResult[]; fleet: FleetResult; minutes: number; hours: number }

const RUNNING_KW = 1;

/** "12 Nov 22:00" (Perth) for hour index h after the period start. */
function hourLabel(startMs: number, h: number): string {
  const d = new Date(startMs + h * 3_600_000 + 8 * 3_600_000);
  return `${d.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]} ${String(d.getUTCHours()).padStart(2, "0")}:00`;
}

/**
 * Hourly counter readings across consecutive days as one array: index h is h hours after the period start.
 * Hour 24 of a day and hour 0 of the next are the same instant; whichever is present is used.
 */
export function hourlyAcross(days: StationDay[], label: string, key: "kwh" | "fuel" | "hours"): (number | null)[] {
  const out: (number | null)[] = new Array(days.length * 24 + 1).fill(null);
  days.forEach((d, di) => {
    const arr = d.gens[label]?.[key];
    if (!arr) return;
    for (let h = 0; h <= 24 && h < arr.length; h++) {
      const v = arr[h];
      if (v != null && Number.isFinite(v) && out[di * 24 + h] == null) out[di * 24 + h] = v;
    }
  });
  return out;
}

/** Run-hours change below this between two readings means the set didn't run (about one minute). */
const STOPPED_HOURS = 0.02;

/**
 * The days with each set's missing kW minutes set to 0 where its run-hours counter shows it was stopped: the
 * readings either side of the stretch (from any day) are the same. A stopped set often sends nothing, so without
 * this its silence reads as a data gap and drops those minutes from site load figures. Gaps where the counter
 * moved, or with no reading on one side, stay missing.
 */
export function withStops(days: StationDay[], labels: string[]): StationDay[] {
  const out = days.map((d) => ({ ...d, gens: { ...d.gens } }));
  for (const label of labels) {
    const hrs = hourlyAcross(days, label, "hours");
    const kw: (number | null)[] = [];
    for (const d of days) { const a = d.gens[label]?.kw ?? []; for (let i = 0; i < 1440; i++) kw.push(a[i] ?? null); }
    let changed = false, p = -1;
    for (let q = 0; q < hrs.length; q++) {
      if (hrs[q] == null) continue;
      if (p >= 0 && Math.abs((hrs[q] as number) - (hrs[p] as number)) < STOPPED_HOURS)
        for (let m = p * 60; m < q * 60 && m < kw.length; m++) if (kw[m] == null) { kw[m] = 0; changed = true; }
      p = q;
    }
    if (!changed) continue;
    out.forEach((d, di) => {
      const g = d.gens[label];
      d.gens[label] = { kw: kw.slice(di * 1440, di * 1440 + 1440), kwh: g?.kwh ?? [], fuel: g?.fuel ?? [], hours: g?.hours ?? [] };
    });
  }
  return out;
}

export interface CounterTotal {
  /** Sum of plausible increases between readings, or null with no two readings (or an unreliable counter). */
  total: number | null;
  first: number | null; last: number | null;
  /** Hour index of the first and last reading used. */
  firstIdx: number; lastIdx: number;
  /** Steps left out: backwards (counter reset, controller restart or swap) or too big for the time they cover. */
  skipped: { at: number; from: number; to: number; why: "reset" | "jump" }[];
  /** Most of the counter's movement was impossible: the meter can't be trusted for this period. */
  unreliable: boolean;
}

/**
 * Total over readings[0..=endIdx]: adds each step between consecutive readings, skipping steps that go backwards
 * (controller restarts restore an older saved value; resets or swaps start again lower, and a restart from zero
 * counts its new reading) and steps the set couldn't have made. A step is possible when it fits the set's spare
 * capacity over the last 48 hours: maxPerHour × hours since an earlier reading, less what the counter has already
 * moved since then. So a counter can catch up after ComAp logging stalls or lags (flat or slow, then one big step),
 * while a spike on a set already running flat out is left out. Summing steps keeps the real running either side of
 * a reset, which end minus start would lose.
 */
export function counterTotal(readings: (number | null)[], endIdx: number, maxPerHour: number | null): CounterTotal {
  let total: number | null = null, first: number | null = null, last: number | null = null, firstIdx = -1, lastIdx = -1;
  let jumped = 0;
  let recent: { i: number; v: number }[] = []; // accepted readings in the last 48 hours, oldest first
  const skipped: CounterTotal["skipped"] = [];
  for (let i = 0; i <= Math.min(endIdx, readings.length - 1); i++) {
    const v = readings[i];
    if (v == null) continue;
    if (last == null) { first = v; firstIdx = i; total = 0; recent = [{ i, v }]; last = v; lastIdx = i; continue; }
    const step = v - last;
    recent = recent.filter((r) => i - r.i <= 48);
    if (!recent.length) recent = [{ i: lastIdx, v: last }];
    const spare = maxPerHour == null ? Infinity : Math.max(...recent.map((r) => maxPerHour * (i - r.i) - (last! - r.v))) + 0.2;
    if (step < -0.05) {
      if (v >= 0 && v <= (maxPerHour == null ? Infinity : maxPerHour * (i - lastIdx) + 0.2)) total = (total as number) + v; // restarted from zero
      skipped.push({ at: i, from: last, to: v, why: "reset" });
      recent = [{ i, v }];
    } else if (step > spare) {
      skipped.push({ at: i, from: last, to: v, why: "jump" }); jumped += step;
      recent = [{ i, v }];
    } else {
      total = (total as number) + Math.max(0, step);
      recent.push({ i, v });
    }
    last = v; lastIdx = i;
  }
  const jumps = skipped.filter((x) => x.why === "jump").length;
  const unreliable = jumps >= 3 && jumped > 0.25 * Math.max(1e-9, total ?? 0);
  return { total: unreliable ? null : total, first, last, firstIdx, lastIdx, skipped, unreliable };
}

/** Energy (kWh) and running minutes from 1-minute kW over [from, to) minutes. */
function telemetry(kw: (number | null)[], from: number, to: number) {
  let kwh = 0, run = 0, covered = 0;
  for (let i = Math.max(0, from); i < Math.min(to, kw.length); i++) {
    const m = kw[i];
    if (m == null) continue;
    covered++;
    if (m > RUNNING_KW) { kwh += m / 60; run++; }
  }
  return { kwh, hours: run / 60, covered, span: Math.max(0, Math.min(to, kw.length) - Math.max(0, from)) };
}

/**
 * Period covering the first `minutes` minutes of the given consecutive days (which start at a Perth midnight).
 * Totals come from the hourly counters (see counterTotal). Any stretch before the first or after the last counter
 * reading (a missing first or last day, a set added part-way, today's unfinished hour) is filled from the 1-minute
 * telemetry, with metered fuel scaled from the set's own litres per kWh. Such figures are flagged as not exact.
 */
export function periodFromDays(rawDays: StationDay[], gens: PeriodGen[], minutes: number, startMs: number): PeriodResult {
  const days = withStops(rawDays, gens.map((g) => g.label));
  const hours = minutes / 60;
  const endIdx = Math.floor(minutes / 60);
  const perGen = gens.map((g) => {
    const kw: (number | null)[] = [];
    for (const d of days) kw.push(...(d.gens[g.label]?.kw ?? new Array(1440).fill(null)));
    kw.length = Math.min(kw.length, minutes);
    while (kw.length < minutes) kw.push(null);

    const prime = g.primeKw > 0 ? g.primeKw : null;
    const kwhT = counterTotal(hourlyAcross(days, g.label, "kwh"), endIdx, prime == null ? null : prime * 1.5);
    const hrsT = counterTotal(hourlyAcross(days, g.label, "hours"), endIdx, 1.05);
    const fuelT = counterTotal(hourlyAcross(days, g.label, "fuel"), endIdx, prime == null ? null : prime * 0.5);
    const notes: string[] = [];
    for (const [name, t] of [["kWh", kwhT], ["run hours", hrsT], ["fuel", fuelT]] as const) {
      if (t.unreliable) { notes.push(`${name} counter unreliable this period (${t.skipped.length} impossible steps); ${name === "fuel" ? "fuel left blank" : `${name} taken from telemetry`}`); continue; }
      for (const s of t.skipped) notes.push(`${name} counter ${s.why === "reset" ? "went backwards" : "jumped"} ${s.from} → ${s.to} (${hourLabel(startMs, s.at)}); step left out`);
      if (t.total != null && t.lastIdx < endIdx && endIdx - t.lastIdx > 1 && name === "kWh") notes.push(`kWh counter readings stop at ${hourLabel(startMs, t.lastIdx)}`);
      if (t.total != null && t.firstIdx > 1 && name === "kWh") notes.push(`kWh counter readings start at ${hourLabel(startMs, t.firstIdx)}`);
    }

    // Fill the stretches the counters don't cover from telemetry.
    const fill = (t: CounterTotal) => {
      if (t.total == null) return telemetry(kw, 0, minutes);
      const head = telemetry(kw, 0, t.firstIdx * 60), tail = telemetry(kw, t.lastIdx * 60, minutes);
      return { kwh: head.kwh + tail.kwh, hours: head.hours + tail.hours, covered: head.covered + tail.covered, span: head.span + tail.span };
    };
    const fk = fill(kwhT), fh = fill(hrsT);
    const whole = telemetry(kw, 0, minutes);
    const known = (t: CounterTotal, f: { covered: number; span: number }) => t.total != null || f.covered > 0;
    const kwh = known(kwhT, fk) ? (kwhT.total ?? 0) + fk.kwh : null;
    const runHours = known(hrsT, fh) ? (hrsT.total ?? 0) + fh.hours : null;
    let fuel: number | null = null;
    if (fuelT.total != null) {
      const ff = fill(fuelT);
      // Litres per kWh from the counted stretch, applied to the energy outside it.
      const lpk = kwhT.total ? fuelT.total / kwhT.total : null;
      fuel = fuelT.total + (ff.kwh > 0 ? (lpk == null ? NaN : ff.kwh * lpk) : 0);
      if (!Number.isFinite(fuel)) { fuel = fuelT.total; notes.push("fuel for part of the period could not be worked out"); }
    } else if (!fuelT.unreliable && whole.covered > 0 && whole.kwh === 0) fuel = 0; // never ran: no fuel used
    if (kwhT.total == null && kwh != null) notes.push("no kWh counter readings; energy taken from telemetry");
    else if (fk.kwh >= 1) notes.push(`${Math.round(fk.kwh)} kWh outside the counter readings taken from telemetry`);
    const exact = kwhT.firstIdx === 0 && kwhT.lastIdx === endIdx && hrsT.firstIdx === 0 && hrsT.lastIdx === endIdx
      && !kwhT.skipped.length && !hrsT.skipped.length && !fuelT.skipped.length;

    return genFromMinutes({
      id: g.label, primeKw: g.primeKw, fuelFactor: g.fuelFactor, fuelCurve: g.fuelCurve, minutes: kw, startMs, calHours: hours,
      kwhStart: kwhT.first, kwhEnd: kwhT.last, fuelStart: fuelT.first, fuelEnd: fuelT.last, hoursStart: hrsT.first, hoursEnd: hrsT.last,
      totals: { kwh, fuel, hours: runHours, exact, notes },
    });
  });
  return { gens: perGen.map((p) => p.result), fleet: fleetMonth(perGen, hours), minutes, hours };
}
