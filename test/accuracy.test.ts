import { describe, it, expect } from "vitest";
import { periodFromDays, counterTotal, type StationDay, type DayGen } from "../src/report/period.ts";
import { fleetMonth, genFromMinutes, litresPerHourAt } from "../src/report/calc.ts";
import { dayComplete, dayGaps, perthDayStart } from "../src/report/days.ts";

const DAY = 86_400_000;
/** One generator-day at a steady kW, counters rising at that rate from the given start values. */
function genDay(kw: number | null, start: { kwh: number; hours: number; fuel: number }, lPerKwh = 0.25): DayGen {
  const running = kw != null && kw > 1;
  return {
    kw: new Array(1440).fill(kw),
    kwh: Array.from({ length: 25 }, (_, h) => start.kwh + (running ? kw! * h : 0)),
    hours: Array.from({ length: 25 }, (_, h) => start.hours + (running ? h : 0)),
    fuel: Array.from({ length: 25 }, (_, h) => start.fuel + (running ? kw! * h * lPerKwh : 0)),
  };
}
const day = (d: string, gens: Record<string, DayGen>): StationDay => ({ day: d, gens, complete: true, as_of: "" });
const G1 = { label: "G1", primeKw: 400, fuelFactor: 1 };

describe("counter totals across a month", () => {
  it("keeps a month's figures when the last day has no data (not zero)", () => {
    const days = [
      day("2026-11-01", { G1: genDay(200, { kwh: 0, hours: 0, fuel: 0 }) }),
      day("2026-11-02", { G1: genDay(200, { kwh: 4800, hours: 24, fuel: 1200 }) }),
      day("2026-11-03", {}),
    ];
    const r = periodFromDays(days, [G1], 3 * 1440, perthDayStart("2026-11-01"));
    expect(r.gens[0].kwh).toBe(9600);
    expect(r.gens[0].runHours).toBe(48);
    expect(r.gens[0].fuelL).toBe(2400);
    expect(r.fleet.kwh).toBe(9600);
    expect(r.gens[0].counters.exact).toBe(false);
  });

  it("fills a missing first day from telemetry and keeps metered fuel in proportion", () => {
    const d1 = genDay(200, { kwh: 0, hours: 0, fuel: 0 });
    d1.kwh = new Array(25).fill(null); d1.hours = new Array(25).fill(null); d1.fuel = new Array(25).fill(null); // kW only
    const days = [day("2026-11-01", { G1: d1 }), day("2026-11-02", { G1: genDay(200, { kwh: 4800, hours: 24, fuel: 1200 }) })];
    const r = periodFromDays(days, [G1], 2 * 1440, perthDayStart("2026-11-01"));
    expect(r.gens[0].kwh).toBeCloseTo(9600);
    expect(r.gens[0].runHours).toBeCloseTo(48);
    expect(r.gens[0].fuelL).toBeCloseTo(2400);
    expect(r.gens[0].notes?.join(" ")).toMatch(/telemetry/);
  });

  it("reads a stopped standby set with no counter changes as zero, not missing", () => {
    const stopped = genDay(0, { kwh: 0, hours: 0, fuel: 0 });
    stopped.kwh = new Array(25).fill(null); stopped.hours = new Array(25).fill(null); stopped.fuel = new Array(25).fill(null);
    const r = periodFromDays([day("2026-11-01", { G1: stopped })], [G1], 1440, perthDayStart("2026-11-01"));
    expect(r.gens[0]).toMatchObject({ kwh: 0, runHours: 0, fuelL: 0 });
  });

  it("skips a counter going backwards and keeps the running either side (United North G4, 15 Nov)", () => {
    const kwh = [1367833, 1368053, 1368253, 1368487, 1366939, 1367154, 1367380, 1367604, 1367841];
    const t = counterTotal(kwh, kwh.length - 1, 1022 * 1.5);
    expect(t.total).toBe((1368487 - 1367833) + (1367841 - 1366939));
    expect(t.skipped).toEqual([expect.objectContaining({ why: "reset", from: 1368487, to: 1366939 })]);
  });

  it("skips a jump that couldn't have happened in the time since the counter last moved", () => {
    const hours = [1178.1, 1178.1, 1187.3, 1188.2, 1188.2]; // +9.2 h after only 2 h
    const t = counterTotal(hours, 4, 1.05);
    expect(t.total).toBeCloseTo(0.9);
    expect(t.skipped[0].why).toBe("jump");
  });

  it("keeps a catch-up after ComAp logging stalls (Box Cut G3, 29 Nov: flat 9 h, then +9.2 h)", () => {
    const hours = [1177.1, 1178.1, ...new Array(9).fill(1178.1), 1187.3, 1188.2];
    const t = counterTotal(hours, hours.length - 1, 1.05);
    expect(t.total).toBeCloseTo(11.1);
    expect(t.skipped).toEqual([]);
  });

  it("treats a meter with mostly impossible steps as unreliable rather than half-counting it", () => {
    const fuel = [0, 300, 600, 900, 1200, 1210, 1220]; // 300 L/h on a set that can burn 200 L/h at most
    const t = counterTotal(fuel, fuel.length - 1, 200);
    expect(t.unreliable).toBe(true);
    expect(t.total).toBeNull();
  });

  it("never gives negative totals after a controller swap", () => {
    const d1 = genDay(200, { kwh: 9_999_000, hours: 40_000, fuel: 5_000_000 });
    const d2 = genDay(200, { kwh: 0, hours: 0, fuel: 0 });
    const r = periodFromDays([day("2026-11-01", { G1: d1 }), day("2026-11-02", { G1: d2 })], [G1], 2 * 1440, perthDayStart("2026-11-01"));
    expect(r.gens[0].kwh).toBe(9600);
    expect(r.gens[0].runHours).toBe(48);
    expect(r.gens[0].utilPct).toBeGreaterThan(0);
  });
});

describe("estimated fuel and fleet totals", () => {
  const spec = [{ pct: 25, lph: 66.4 }, { pct: 50, lph: 123.3 }, { pct: 75, lph: 182.2 }, { pct: 100, lph: 245.7 }];

  it("scales an estimate up when telemetry has gaps but the counters ran", () => {
    const prime = 1022.4, kw = prime / 2;
    const minutes = new Array(1440).fill(kw).map((v, i) => (i < 600 ? null : v)); // 10-hour gap
    const g = genFromMinutes({ id: "G1", primeKw: prime, fuelCurve: spec, minutes, startMs: 0, calHours: 24,
      kwhStart: 0, kwhEnd: kw * 24, fuelStart: null, fuelEnd: null, hoursStart: 0, hoursEnd: 24 });
    expect(g.result.fuelL).toBeCloseTo(24 * 123.3, 0);
    expect(g.result.kwhPerL).toBeCloseTo(4.146, 2);
  });

  it("works out fleet efficiency and intensity only over sets with fuel figures", () => {
    const mk = (id: string, fuelEnd: number | null) => genFromMinutes({ id, primeKw: 400, minutes: new Array(1440).fill(200), startMs: 0, calHours: 24,
      kwhStart: 0, kwhEnd: 4800, fuelStart: fuelEnd == null ? null : 0, fuelEnd, hoursStart: 0, hoursEnd: 24 });
    const f = fleetMonth([mk("G1", 1200), mk("G2", null)], 24);
    expect(f.kwhPerL).toBe(4);
    expect(f.intensityKgPerMWh).toBeCloseTo((1200 * 0.00271 * 1e6) / 4800);
    expect(f.fuelMissingSets).toEqual(["G2"]);
  });

  it("gives a usable figure from a curve with a duplicate % point or a single point at 0%", () => {
    expect(Number.isFinite(litresPerHourAt([{ pct: 25, lph: 60 }, { pct: 25, lph: 66 }, { pct: 50, lph: 120 }], 10)!)).toBe(true);
    expect(litresPerHourAt([{ pct: 25, lph: 60 }, { pct: 25, lph: 66 }, { pct: 50, lph: 120 }], 25)).toBeCloseTo(63);
    expect(litresPerHourAt([{ pct: 0, lph: 12 }], 40)).toBe(12);
    // A steep low end never reaches zero for a running set.
    expect(litresPerHourAt([{ pct: 25, lph: 20 }, { pct: 50, lph: 120 }], 5)!).toBeGreaterThan(0);
  });

  it("weights fleet % of prime by each set's rating", () => {
    const mk = (id: string, prime: number) => genFromMinutes({ id, primeKw: prime, minutes: new Array(60).fill(prime / 2), startMs: 0, calHours: 1,
      kwhStart: 0, kwhEnd: prime / 2, fuelStart: 0, fuelEnd: 10, hoursStart: 0, hoursEnd: 1 });
    expect(fleetMonth([mk("A", 1000), mk("B", 200)], 1).avgPctPrime).toBeCloseTo(50);
    expect(fleetMonth([mk("B", 200), mk("A", 1000)], 1).avgPctPrime).toBeCloseTo(50);
  });

  it("doesn't read a gap on one set as a drop in site load", () => {
    const mk = (id: string, gap: boolean) => genFromMinutes({ id, primeKw: 400, minutes: new Array(1440).fill(300).map((v, i) => (gap && i >= 600 && i < 660 ? null : v)),
      startMs: 0, calHours: 24, kwhStart: 0, kwhEnd: 7200, fuelStart: 0, fuelEnd: 1800, hoursStart: 0, hoursEnd: 24 });
    const f = fleetMonth([mk("G1", false), mk("G2", true)], 24);
    expect(f.minSiteKw).toBe(600);
    expect(f.daily[0].avgKw).toBe(600);
    expect(f.daily[0].hours).toBe(24);
  });
});

describe("day completeness", () => {
  const end = perthDayStart("2026-11-07") + DAY;
  const full = { G1: genDay(200, { kwh: 0, hours: 0, fuel: 0 }) };
  const empty = { G1: { kw: new Array(1440).fill(null), kwh: [], hours: [], fuel: [] } };

  it("isn't complete with no data, so it's fetched again", () => {
    expect(dayComplete(empty, ["G1"], 0, end, end + 3_600_000)).toBe(false);
    expect(dayComplete(full, ["G1"], 0, end, end + 3_600_000)).toBe(true);
    expect(dayComplete(full, ["G1", "G2"], 0, end, end + 3_600_000)).toBe(false); // G2 missing
    expect(dayComplete(full, ["G1"], 1, end, end + 3_600_000)).toBe(false);      // unit not found in ComAp
  });
  it("stops retrying after a week and reports the gap instead", () => {
    expect(dayComplete(empty, ["G1"], 0, end, end + 8 * DAY)).toBe(true);
    expect(dayGaps({ day: "2026-11-07", gens: empty }, ["G1"], end + 8 * DAY)).toEqual(["G1 0%"]);
    expect(dayGaps({ day: "2026-11-07", gens: full }, ["G1"], end + 8 * DAY)).toEqual([]);
  });
  it("doesn't count today's unfinished minutes as a gap", () => {
    const start = perthDayStart("2026-12-09");
    const today = { G1: { ...genDay(200, { kwh: 0, hours: 0, fuel: 0 }), kw: new Array(1440).fill(null).map((_, i) => (i < 600 ? 200 : null)) } };
    expect(dayGaps({ day: "2026-12-09", gens: today }, ["G1"], start + 600 * 60_000)).toEqual([]);
  });
});
