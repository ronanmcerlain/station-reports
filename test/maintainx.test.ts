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

import { meterMismatch, procedureSections, summarise, toDetail, workOrderList } from "../src/maintainx/detail.ts";
import type { MxField } from "../src/maintainx/client.ts";

describe("MaintainX work order detail", () => {
  const f = (o: Partial<MxField>): MxField => ({ id: 0, parentId: null, type: "TEXT", label: "", value: null, ...o });
  const fields: MxField[] = [
    f({ id: 1, type: "HEADING", label: " Starting System" }),
    f({ id: 2, parentId: 1, type: "INSPECTION_CHECK", label: "Inspect Batteries. Pass", value: { text: "PASS", attachments: [{ id: 9, fileName: "photo.jpeg", url: "https://x/p.jpg", mimeType: "image/jpeg" }] } }),
    f({ id: 3, parentId: 1, type: "YES_NO_NA", label: "Not answered", value: { text: "" } }),
    f({ id: 4, type: "HEADING", label: "Empty heading" }),
    f({ id: 5, type: "TEXT", label: "Hour Meter Reading", value: { text: "1922" } }),
    f({ id: 6, type: "METER", label: "Kilowatt Meter Reading", value: { text: "331769" }, meter: { id: 829970, name: "GE134", unit: "Hours" } }),
    f({ id: 7, type: "CHECKLIST", label: "As Found Engine Load", value: { text: "[\"Between 30% - 70%\"]" } }),
    f({ id: 8, type: "UNSUPPORTED", label: "" }),
    f({ id: 9, type: "SIGNATURE", label: "Technicians Signature ", value: { attachments: [{ id: 10, fileName: "sig.png", url: "https://x/s.png", mimeType: "image/png" }] } }),
  ];

  it("groups answers under headings, drops blanks and flags a kWh field writing to an hours meter", () => {
    const s = procedureSections(fields);
    expect(s.map((x) => x.heading)).toEqual(["Starting System", null]);
    expect(s[0].answers).toHaveLength(1);
    const top = s[1].answers;
    expect(top.map((a) => a.answer)).toEqual(["1922", "331769", "Between 30% - 70%"]);
    expect(top[1].meter).toBe("GE134 (Hours)");
    expect(top[1].meterWarning).toMatch(/Hours meter/);
    expect(top[0].meterWarning).toBeFalsy();
  });

  it("summarises the works briefly: checks, failures, readings and real notes only", () => {
    const m = summarise(procedureSections([...fields,
      f({ id: 20, type: "INSPECTION_CHECK", label: "Fan Belt", value: { text: "FAIL" } }),
      f({ id: 21, type: "TEXT", label: "Service recommendations and comments", value: { text: "Replace fan belt next visit" } }),
      f({ id: 22, type: "TEXT", label: "Other comments", value: { text: "Nil" } }),
      f({ id: 23, type: "TEXT", label: "Technicians Name:", value: { text: "Michael" } }),
    ]));
    expect(m.checks).toBe(2);
    expect(m.failed).toEqual(["Fan Belt"]);
    expect(m.readings.map((r) => r.label)).toEqual(["Hour Meter Reading", "Kilowatt Meter Reading", "As Found Engine Load"]);
    expect(m.notes).toEqual([{ label: "Service recommendations and comments", text: "Replace fan belt next visit" }]);
    expect(m.meterWarnings).toHaveLength(1);
    expect(JSON.stringify(m)).not.toMatch(/https:/);
  });

  it("only warns when label and meter unit disagree", () => {
    expect(meterMismatch("Hour Meter Reading", "Hours")).toBeNull();
    expect(meterMismatch("Hour Meter Reading", "kWh")).toMatch(/kWh meter/);
    expect(meterMismatch("Kilowatt Meter Reading", "kWh")).toBeNull();
  });

  it("builds the detail with names, parts and comments", () => {
    const d = toDetail({ id: 5, sequentialId: 8675, assetId: 10, title: "350hr Service", status: "DONE", type: "PREVENTIVE", createdAt: "2026-12-04T07:36:45Z",
      completedAt: "2026-12-04T08:10:21Z", completerId: 1, assigneeIds: [1, 2], procedure: { title: "Himoinsa 350 hr", fields },
      parts: [{ id: 1, name: "Oil Filter - Scania", quantityUsed: 1 }], asset: { id: 10, name: "GE134 Himoinsa 500kVa" } },
      new Map([[1, "Michael Lawrence"]]), [{ content: " Topped up coolant ", createdAt: "2026-12-04T08:00:00Z", authorId: 1 }, { content: "", createdAt: "x" }]);
    expect(d.url).toBe("https://app.getmaintainx.com/workorders/5");
    expect(d.completedBy).toBe("Michael Lawrence");
    expect(d.assignees).toEqual(["Michael Lawrence", "User 2"]);
    expect(d.parts).toEqual([{ name: "Oil Filter - Scania", qty: 1 }]);
    expect(d.comments).toEqual([{ by: "Michael Lawrence", at: "2026-12-04T08:00:00Z", text: "Topped up coolant" }]);
  });

  it("merges recent and open lists without duplicates, newest first", () => {
    const l = workOrderList([
      wo({ id: 1, assetId: 10, completedAt: "2026-12-01T00:00:00Z" }),
      wo({ id: 2, assetId: 99, status: "OPEN", updatedAt: "2026-12-05T00:00:00Z" }),
      wo({ id: 1, assetId: 10, completedAt: "2026-12-01T00:00:00Z" }),
    ], new Map([[10, { gen: "G1 (GE134)", station: "Box Cut" }]]));
    expect(l.map((x) => x.id)).toEqual([2, 1]);
    expect(l[1]).toMatchObject({ gen: "G1 (GE134)", station: "Box Cut" });
    expect(l[0].station).toBe("");
  });
});
