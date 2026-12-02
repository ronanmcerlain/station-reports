import { describe, it, expect } from "vitest";
import { ComapClient } from "../src/comap/client.ts";
import { importMonth } from "../src/report/import.ts";
import { SIGNALS } from "../src/report/signals.ts";
import { STATIONS, type StationConfig } from "../src/report/stations.ts";

// Synthetic ComAp: every unit runs at 500 kW all month, logged each minute; counters rise accordingly.
function fakeFetch(): typeof fetch {
  return (async (input: string | URL) => {
    const url = new URL(String(input));
    const j = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (url.pathname.endsWith("/authenticate")) return j({ access_token: "T" });
    if (url.pathname.endsWith("/units")) return j({ units: STATIONS.gw.gens.map((g, i) => ({ name: g.unitName, unitGuid: `u${i}` })) });
    const [mm, dd, yy] = url.searchParams.get("from")!.split("/").map(Number);
    const [mm2, dd2, yy2] = url.searchParams.get("to")!.split("/").map(Number);
    const t0 = Date.UTC(yy, mm - 1, dd), t1 = Date.UTC(yy2, mm2 - 1, dd2);
    const base = Date.UTC(2026, 8, 1);
    const mk = (f: (t: number) => number) => {
      const h = [];
      for (let t = t0; t < t1; t += 60_000) h.push({ value: String(f(t)), validFrom: new Date(t).toISOString(), validTo: new Date(t + 60_000).toISOString() });
      return h;
    };
    const hrs = (t: number) => (t - base) / 3_600_000;
    return j({ values: [
      { valueGuid: SIGNALS.powerKw, history: mk(() => 500) },
      { valueGuid: SIGNALS.energyKwh, history: mk((t) => Math.round(hrs(t) * 500)) },
      { valueGuid: SIGNALS.fuelL, history: mk((t) => Math.round(hrs(t) * 125 * 10) / 10) },
      { valueGuid: SIGNALS.runHours, history: mk((t) => Math.round(hrs(t) * 10) / 10) },
    ] });
  }) as unknown as typeof fetch;
}

describe("importMonth", () => {
  it("imports a full month for every generator and builds station figures", async () => {
    const client = new ComapClient({ comapKey: "k", clientId: "c", secret: "s", loginId: "l", fetchImpl: fakeFetch(), sleep: async () => {} });
    const st: StationConfig = STATIONS.gw;
    const t = Date.now();
    const r = await importMonth(client, st, 2026, 10);
    expect(Date.now() - t).toBeLessThan(25_000);
    expect(r.warnings).toEqual([]);
    expect(r.gens.length).toBe(4);
    const g = r.gens[0];
    expect(g.runHours).toBeCloseTo(744, 0);
    expect(g.kwh).toBeCloseTo(372000, -1);
    expect(g.kwhPerL).toBeCloseTo(4, 2);
    expect(g.bandHours[2]).toBeCloseTo(744, 0);
    expect(r.fleet!.peakSiteKw).toBe(2000);
    expect(r.fleet!.opHours).toBe(744);
    expect(r.fleet!.daily.length).toBe(31);
  }, 60_000);
});
