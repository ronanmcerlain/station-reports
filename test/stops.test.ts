import { describe, expect, it } from "vitest";
import { withStops, type StationDay } from "../src/report/period";

const blank = (): (number | null)[] => new Array(1440).fill(null);
const hours = (v: number | null): (number | null)[] => new Array(25).fill(v);
const day = (d: string, kw: (number | null)[], hrs: (number | null)[]): StationDay =>
  ({ day: d, complete: true, as_of: "", gens: { G1: { kw, kwh: [], fuel: [], hours: hrs } } });

describe("withStops", () => {
  it("fills a silent stretch with 0 when the hour counter is the same on both sides, across days", () => {
    const d1 = day("2026-11-01", blank(), [...new Array(24).fill(null), 100]);  // reading at 24:00
    const d2 = day("2026-11-02", blank(), new Array(25).fill(null));             // nothing at all
    const d3 = day("2026-11-03", blank(), [100, ...new Array(24).fill(null)]);   // same reading at 00:00
    const out = withStops([d1, d2, d3], ["G1"]);
    expect(out[1].gens.G1.kw.every((v) => v === 0)).toBe(true);
    expect(out[0].gens.G1.kw.every((v) => v == null)).toBe(true); // before the first reading: unknown
  });
  it("leaves the gap when the counter moved, and never overwrites real kW", () => {
    const kw = blank(); kw[30] = 250;
    const moved = withStops([day("2026-11-01", blank(), [10, ...new Array(23).fill(null), 15])], ["G1"]);
    expect(moved[0].gens.G1.kw.every((v) => v == null)).toBe(true);
    const flat = withStops([day("2026-11-01", kw, hours(10))], ["G1"]);
    expect(flat[0].gens.G1.kw[30]).toBe(250);
    expect(flat[0].gens.G1.kw[31]).toBe(0);
  });
  it("doesn't change the input days", () => {
    const d = day("2026-11-01", blank(), hours(5));
    withStops([d], ["G1"]);
    expect(d.gens.G1.kw[0]).toBeNull();
  });
});
