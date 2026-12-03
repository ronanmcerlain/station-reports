import { describe, it, expect } from "vitest";
import { counterAt, efficiencyAt, litresPerHourAt, fleetMonth, genFromMinutes, genMonth, perMinute, perthMonth, toSeries, MIN } from "../src/report/calc.ts";

const iso = (t: number) => new Date(t).toISOString();

describe("perthMonth", () => {
  it("starts at 00:00 AWST (16:00 UTC the day before)", () => {
    const m = perthMonth(2026, 10);
    expect(m.start.toISOString()).toBe("2026-09-30T16:00:00.000Z");
    expect(m.end.toISOString()).toBe("2026-10-31T16:00:00.000Z");
    expect(m.hours).toBe(744);
  });
});

describe("series helpers", () => {
  const s = toSeries([
    { value: "100", validFrom: iso(0), validTo: iso(10 * MIN) },
    { value: "150", validFrom: iso(10 * MIN), validTo: iso(12 * MIN) },
    // gap 12..15
    { value: "0", validFrom: iso(15 * MIN), validTo: iso(20 * MIN) },
  ]);
  it("reads counters at an instant", () => {
    expect(counterAt(s, 11 * MIN).value).toBe(150);
    expect(counterAt(s, 13 * MIN).value).toBe(150); // last known value
    expect(counterAt(s, -1).exact).toBe(false);
  });
  it("expands to minutes with gaps as null", () => {
    expect(perMinute(s, 9 * MIN, 17 * MIN, 0)).toEqual([100, 150, 150, null, null, null, 0, 0]);
    // default carries the last value over short gaps
    expect(perMinute(s, 9 * MIN, 17 * MIN)).toEqual([100, 150, 150, 150, 150, 150, 0, 0]);
  });
});

describe("genMonth / fleetMonth", () => {
  // 1 day "month" of 24 h; set runs 10 h at 120 kW (30% of 400 kW prime) then stops.
  const start = 0, end = 24 * 60 * MIN, hours = 24;
  const run = 10 * 60 * MIN;
  const gen = genMonth({
    id: "G1", primeKw: 400,
    kwh: toSeries([{ value: "1000", validFrom: iso(-MIN), validTo: iso(run) }, { value: "2200", validFrom: iso(run), validTo: iso(end + MIN) }]),
    fuel: toSeries([{ value: "500", validFrom: iso(-MIN), validTo: iso(run) }, { value: "800", validFrom: iso(run), validTo: iso(end + MIN) }]),
    runHours: toSeries([{ value: "50", validFrom: iso(-MIN), validTo: iso(run) }, { value: "60", validFrom: iso(run), validTo: iso(end + MIN) }]),
    power: toSeries([{ value: "120", validFrom: iso(0), validTo: iso(run) }, { value: "0", validFrom: iso(run), validTo: iso(end) }]),
  }, start, end, hours);

  it("takes totals from counters and derives averages", () => {
    const r = gen.result;
    expect(r.kwh).toBe(1200);
    expect(r.fuelL).toBe(300);
    expect(r.runHours).toBe(10);
    expect(r.avgKw).toBe(120);
    expect(r.avgPctPrime).toBe(30);
    expect(r.kwhPerL).toBe(4);
    expect(r.maxKw).toBe(120);
    expect(r.minKw10).toBe(120); // steady windows only; the first and last 10 minutes are skipped
    expect(r.telemetryRunHours).toBe(10);
    expect(r.bandHours).toEqual([0, 0, 10, 0, 0]); // exactly 30% falls in the 30–70% band
    expect(r.powerCoveragePct).toBe(100);
  });

  it("builds station figures, emissions and daily operation", () => {
    const f = fleetMonth([gen], hours, 400);
    expect(f.opHours).toBe(10);
    expect(f.avgSiteKw).toBe(120);
    expect(f.peakSiteKw).toBe(120);
    expect(f.scope1T).toBeCloseTo(300 * 0.00271);
    expect(f.intensityKgPerMWh).toBeCloseTo((300 * 0.00271 * 1e6) / 1200);
    expect(f.daily[0]).toMatchObject({ day: 1, hours: 10, peakKw: 120 });
  });

  it("applies a fuel meter correction factor", () => {
    const g = genMonth({ id: "R1", primeKw: 1022, fuelFactor: 5,
      kwh: toSeries([{ value: "0", validFrom: iso(-MIN), validTo: iso(end + MIN) }]),
      fuel: toSeries([{ value: "10", validFrom: iso(-MIN), validTo: iso(MIN) }, { value: "30", validFrom: iso(MIN), validTo: iso(end + MIN) }]),
      runHours: toSeries([]), power: toSeries([]) }, start, end, hours);
    expect(g.result.fuelL).toBe(100);
    expect(g.result.runHours).toBeNull();
  });
});

describe("min kW ignores start-up and shut-down", () => {
  it("skips the low window just before a stop", () => {
    const start = 0, end = 6 * 60 * MIN;
    const g = genMonth({
      id: "G3", primeKw: 404,
      kwh: toSeries([]), fuel: toSeries([]), runHours: toSeries([]),
      power: toSeries([
        { value: "100", validFrom: iso(0), validTo: iso(5 * 60 * MIN - 10 * MIN) },
        { value: "2", validFrom: iso(5 * 60 * MIN - 10 * MIN), validTo: iso(5 * 60 * MIN) }, // unloading
        { value: "0", validFrom: iso(5 * 60 * MIN), validTo: iso(end) },
      ]),
    }, start, end, 6);
    expect(g.result.minKw10).toBe(100);
  });
});

describe("generators without a rating", () => {
  it("gives energy, hours and max kW but no % prime or load bands", () => {
    const g = genFromMinutes({ id: "G1", primeKw: 0, minutes: new Array(60).fill(150), startMs: 0, calHours: 1,
      kwhStart: 0, kwhEnd: 150, fuelStart: 0, fuelEnd: 40, hoursStart: 0, hoursEnd: 1 });
    expect(g.result.kwh).toBe(150);
    expect(g.result.maxKw).toBe(150);
    expect(g.result.telemetryRunHours).toBe(1);
    expect(g.result.avgPctPrime).toBeNull();
    expect(g.result.bandHours).toEqual([0, 0, 0, 0, 0]);
  });
});

describe("fuel estimated from load", () => {
  const curve = [{ pct: 25, kwhPerL: 3.85 }, { pct: 50, kwhPerL: 4.14 }, { pct: 75, kwhPerL: 4.21 }];
  it("interpolates the curve and holds flat beyond its ends", () => {
    expect(efficiencyAt(curve, 50)).toBeCloseTo(4.14);
    expect(efficiencyAt(curve, 37.5)).toBeCloseTo((3.85 + 4.14) / 2);
    expect(efficiencyAt(curve, 10)).toBeCloseTo(3.85);
    expect(efficiencyAt(curve, 100)).toBeCloseTo(4.21);
    expect(efficiencyAt([], 50)).toBeNull();
  });
  it("uses the curve instead of the fuel counter and flags the result", () => {
    // 10 h at 500 kW on a 1,000 kW prime set = 50% → 4.14 kWh/L → 5,000 kWh / 4.14 L
    const g = genFromMinutes({ id: "G1", primeKw: 1000, fuelCurve: curve, minutes: new Array(600).fill(500), startMs: 0, calHours: 10,
      kwhStart: 0, kwhEnd: 5000, fuelStart: 0, fuelEnd: 99999, hoursStart: 0, hoursEnd: 10 });
    expect(g.result.fuelEstimated).toBe(true);
    expect(g.result.fuelL).toBeCloseTo(5000 / 4.14, 0);
    expect(g.result.kwhPerL).toBeCloseTo(4.14, 2);
  });
});

describe("fuel from a litres-per-hour curve (SS-STD-SPEC-005)", () => {
  const spec = [{ pct: 25, lph: 66.4 }, { pct: 50, lph: 123.3 }, { pct: 75, lph: 182.2 }, { pct: 100, lph: 245.7 }];
  it("interpolates between load points and extends below 25%", () => {
    expect(litresPerHourAt(spec, 50)).toBeCloseTo(123.3);
    expect(litresPerHourAt(spec, 62.5)).toBeCloseTo((123.3 + 182.2) / 2);
    expect(litresPerHourAt(spec, 0)).toBeCloseTo(66.4 - (123.3 - 66.4), 1); // idle burn ≈ 9.5 L/h
    expect(litresPerHourAt(spec, 110)).toBeGreaterThan(245.7);
  });
  it("estimates a month's fuel for a 1,278 kVA set at 50% load", () => {
    const prime = 1278 * 0.8; // 1,022.4 kW
    const g = genFromMinutes({ id: "G1", primeKw: prime, fuelCurve: spec, minutes: new Array(600).fill(prime / 2), startMs: 0, calHours: 10,
      kwhStart: 0, kwhEnd: prime * 5, fuelStart: 0, fuelEnd: 0, hoursStart: 0, hoursEnd: 10 });
    expect(g.result.fuelL).toBeCloseTo(1233, 0);       // 10 h × 123.3 L/h
    expect(g.result.kwhPerL).toBeCloseTo(4.146, 2);    // matches the spec's 50% point
    expect(g.result.fuelEstimated).toBe(true);
  });
});
