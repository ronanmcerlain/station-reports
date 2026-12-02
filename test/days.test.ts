import { describe, it, expect } from "vitest";
import { ComapClient } from "../src/comap/client.ts";
import { addDays, fetchStationDay, perthDate, perthDayStart } from "../src/report/days.ts";
import { periodFromDays, type StationDay } from "../src/report/period.ts";
import { SIGNALS } from "../src/report/signals.ts";

// One unit running at 500 kW from 2026-11-30 00:00 AWST onwards, logged each minute.
const RUN_FROM = perthDayStart("2026-11-30");
function fake(): typeof fetch {
  return (async (input: string | URL) => {
    const url = new URL(String(input));
    const j = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (url.pathname.endsWith("/authenticate")) return j({ access_token: "T" });
    if (url.searchParams.get("offset")) return j({ values: [{ valueGuid: url.searchParams.get("valueGuids"), history: [] }] });
    const [mm, dd, yy] = url.searchParams.get("from")!.split("/").map(Number);
    const [mm2, dd2, yy2] = url.searchParams.get("to")!.split("/").map(Number);
    const t0 = Date.UTC(yy, mm - 1, dd), t1 = Date.UTC(yy2, mm2 - 1, dd2);
    const g = url.searchParams.get("valueGuids")!;
    const h = [];
    for (let t = t0; t < t1; t += 60_000) {
      const hrs = Math.max(0, (t - RUN_FROM) / 3_600_000);
      const v = g === SIGNALS.powerKw ? (t >= RUN_FROM ? 500 : 0) : g === SIGNALS.energyKwh ? 1000 + hrs * 500 : g === SIGNALS.fuelL ? 200 + hrs * 125 : 10 + hrs;
      h.push({ value: String(Math.round(v * 10) / 10), validFrom: new Date(t).toISOString(), validTo: new Date(t + 60_000).toISOString() });
    }
    return j({ values: [{ valueGuid: g, history: h }] });
  }) as unknown as typeof fetch;
}

describe("perth dates", () => {
  it("converts", () => {
    expect(perthDate(perthDayStart("2026-12-01"))).toBe("2026-12-01");
    expect(addDays("2026-12-01", -1)).toBe("2026-11-30");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("station days → month to date", () => {
  it("stores a day and a partial day, then builds period figures", async () => {
    const client = new ComapClient({ comapKey: "k", clientId: "c", secret: "s", loginId: "l", fetchImpl: fake(), sleep: async () => {} });
    const units = [{ name: "U1", unitGuid: "u1" }];
    const gens = [{ label: "G1", unitName: "U1" }];
    const now = perthDayStart("2026-12-02") + 10 * 3_600_000 + 7 * 60_000; // 2 Dec 10:07 AWST
    const d1 = await fetchStationDay(client, units, gens, "2026-12-01", now);
    const d2 = await fetchStationDay(client, units, gens, "2026-12-02", now);
    expect(d1.complete).toBe(true);
    expect(d2.complete).toBe(false);
    expect(d2.gens.G1.kw.filter((v) => v != null).length).toBe(10 * 60 + 7);
    expect(d2.gens.G1.kwh[11]).toBeNull();
    const days: StationDay[] = [{ day: "2026-12-01", ...d1 }, { day: "2026-12-02", ...d2 }];
    const mins = (24 + 10) * 60; // to the last full hour
    const p = periodFromDays(days, [{ label: "G1", primeKw: 1000, fuelFactor: 1 }], mins, perthDayStart("2026-12-01"));
    expect(p.gens[0].runHours).toBeCloseTo(34, 1);
    expect(p.gens[0].kwh).toBeCloseTo(17000, -1);
    expect(p.gens[0].kwhPerL).toBeCloseTo(4, 1);
    expect(p.fleet.peakSiteKw).toBe(500);
    expect(p.fleet.daily.length).toBe(2);
    expect(p.gens[0].utilPct).toBeCloseTo(100, 0);
  }, 30_000);
});
