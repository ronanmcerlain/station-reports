import { describe, it, expect } from "vitest";
import { discover } from "../src/comap/discover.ts";
import type { ComapClient } from "../src/comap/client.ts";

describe("discover", () => {
  it("reads all units in order, samples history for the first 3 only, and records failures", async () => {
    const units = Array.from({ length: 6 }, (_, i) => ({ name: `GEN_0${i + 1}`, unitGuid: `g${i + 1}` }));
    let historyCalls = 0;
    const client = {
      getToken: async () => "T",
      units: async () => units,
      info: async () => ({}),
      values: async (g: string) => {
        if (g === "g5") throw new Error("boom");
        await new Promise((r) => setTimeout(r, Math.random() * 10));
        return [{ name: "Act power", valueGuid: "P", value: "100", unit: "kW" }];
      },
      history: async () => { historyCalls++; return [{ valueGuid: "P", history: [] }]; },
    } as unknown as ComapClient;
    const r = await discover(client, { maxUnits: 10 });
    expect(r.steps.slice(2).map((s) => s.step)).toEqual(units.map((u) => `Read signals: ${u.name}`));
    expect(r.steps.find((s) => s.step.endsWith("GEN_05"))!.ok).toBe(false);
    expect(r.detail.length).toBe(5);
    expect(historyCalls).toBe(3);
  });
});
