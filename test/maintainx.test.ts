import { describe, it, expect } from "vitest";
import { MaintainxClient, completedInPeriod, type MxWorkOrder } from "../src/maintainx/client.ts";
import { applyWorkOrders, workOrderSection } from "../src/maintainx/report.ts";

const wo = (o: Partial<MxWorkOrder>): MxWorkOrder => ({ id: 1, assetId: 10, title: "Service", status: "DONE", createdAt: "2026-11-01T00:00:00Z", ...o });

describe("MaintainX", () => {
  const from = new Date("2026-10-31T16:00:00Z"), to = new Date("2026-11-30T16:00:00Z");
  const wos = [
    wo({ id: 1, sequentialId: 8432, type: "PREVENTIVE", title: "Himoinsa 500kva - 350hr Service", completedAt: "2026-11-12T03:00:00Z", assetId: 10 }),
    wo({ id: 2, sequentialId: 8481, type: "REACTIVE", title: "Oil pump failure", completedAt: "2026-11-24T03:00:00Z", assetId: 11 }),
    wo({ id: 3, type: "PREVENTIVE", completedAt: "2026-12-02T03:00:00Z" }),           // next month
    wo({ id: 4, type: "REACTIVE", status: "IN_PROGRESS", completedAt: null }),         // not done
  ];

  it("keeps only work orders completed in the month (Perth time)", () => {
    expect(completedInPeriod(wos, from, to).map((w) => w.id)).toEqual([1, 2]);
  });

  it("writes Scheduled and Unplanned rows and leaves the others", () => {
    const s = workOrderSection(completedInPeriod(wos, from, to), new Map([[10, "G2 (GE086)"], [11, "G8 (GE085)"]]));
    const rows = applyWorkOrders([
      { item: "Scheduled maintenance", status: "", detail: "" },
      { item: "Unplanned maintenance & faults", status: "Nil", detail: "" },
      { item: "Health & safety", status: "Nil", detail: "No incidents." },
    ], s);
    expect(rows[0]).toEqual({ item: "Scheduled maintenance", status: "Complete", detail: "12 Nov: G2 (GE086) – Himoinsa 500kva - 350hr Service (WO #8432)" });
    expect(rows[1].detail).toBe("24 Nov: G8 (GE085) – Oil pump failure (WO #8481)");
    expect(rows[2].detail).toBe("No incidents.");
  });

  it("asks for all pages of work orders, filtered by asset and date", async () => {
    const urls: string[] = [];
    const f = (async (u: string) => {
      urls.push(String(u));
      const page2 = String(u).includes("cursor=");
      return new Response(JSON.stringify({ workOrders: [wo({ id: page2 ? 2 : 1 })], nextCursor: page2 ? null : "c1" }), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await new MaintainxClient("k", f).workOrders([10, 11], from);
    expect(r.map((w) => w.id)).toEqual([1, 2]);
    expect(urls[0]).toContain("assets=10&assets=11");
    expect(urls[0]).toContain("updatedAt[gte]=2026-10-31T16%3A00%3A00.000Z");
  });

  it("explains a missing key", () => {
    expect(() => new MaintainxClient("")).toThrow(/MAINTAINX_API_KEY/);
  });
});
