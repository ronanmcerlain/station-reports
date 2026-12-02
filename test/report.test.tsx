import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { periodFromDays, type StationDay } from "../src/report/period.ts";
import { draftContent } from "../src/report/content.ts";
import { ReportView } from "../src/report/ReportView.tsx";
import type { ReportTelemetry } from "../src/report/build.ts";

// Two-day "month": G1 runs at 100 kW (25% of 400 kW prime -> underloaded), G2 at 200 kW.
function day(d: string, kw1: number, kw2: number, startHours: number): StationDay {
  const mk = (kw: number, k0: number, f0: number, h0: number) => ({
    kw: new Array(1440).fill(kw),
    kwh: Array.from({ length: 25 }, (_, h) => k0 + kw * h), fuel: Array.from({ length: 25 }, (_, h) => f0 + (kw / 4) * h), hours: Array.from({ length: 25 }, (_, h) => h0 + h),
  });
  return { day: d, complete: true, as_of: "", gens: { G1: mk(kw1, 1000 + startHours * kw1, 100 + startHours * kw1 / 4, startHours), G2: mk(kw2, 5000 + startHours * kw2, 500 + startHours * kw2 / 4, startHours) } };
}

const res = periodFromDays([day("2026-11-01", 100, 200, 0), day("2026-11-02", 100, 200, 24)], [{ label: "G1", primeKw: 400, fuelFactor: 1 }, { label: "G2", primeKw: 400, fuelFactor: 1 }], 2880, 0);
const t: ReportTelemetry = {
  station: { key: "x", name: "Test", client: "Client Co", site: "Site", docPrefix: "EN9999", primeFactor: 0.8, benchmarkPointPct: 50, benchmarkKwhPerL: 4.31, benchmarkSpec: "SPEC" },
  period: { year: 2026, month: 11, label: "November 2026", range: "1–30 November 2026", calHours: 48, daysExpected: 2, daysMissing: [], partFrom: null },
  docNo: "EN9999-RPT-EOM-202611",
  gens: res.gens.map((g) => ({ ...g, label: g.id, asset: `GE${g.id}`, model: "Model", engine: null, alternator: null, kva: 500, role: "Duty" })),
  fleet: res.fleet, prior: null, generatedAt: "",
};

describe("monthly report", () => {
  it("drafts key points from the figures and flags underloaded sets", () => {
    const c = draftContent(t, "Intro text.", null);
    expect(c.keyPoints).toContain("kWh generated");
    expect(c.keyPoints).toMatch(/G1 \(GEG1\) flagged underloaded/);
    expect(c.momComm).toMatch(/first monthly report/i);
    expect(c.actions).toEqual([]);
  });

  it("carries forward open actions and recommendations", () => {
    const prev = { ...draftContent(t, null, null), actions: [{ action: "A", resp: "SS", status: "Open", due: "" }, { action: "B", resp: "SS", status: "Closed", due: "" }], recs: [{ title: "R", text: "t" }] };
    const c = draftContent(t, null, prev);
    expect(c.actions.map((a) => a.action)).toEqual(["A"]);
    expect(c.recs).toHaveLength(1);
  });

  it("renders all seven sections and hides section 07 until approved", () => {
    const c = draftContent(t, "Intro text.", null);
    c.actions = [{ action: "Do the thing", resp: "SS", status: "Open", due: "Dec" }];
    const hidden = renderToStaticMarkup(<ReportView t={t} c={c} showActions={false} />);
    for (const s of ["Performance summary", "Generator loading", "Fuel &amp; efficiency", "Emissions", "Month on month", "Operations, maintenance &amp; HSE", "Actions &amp; recommendations"]) expect(hidden).toContain(s);
    expect(hidden).toContain("have not been added yet");
    expect(hidden).not.toContain("Do the thing");
    expect(hidden).toContain("EN9999-RPT-EOM-202611");
    const shown = renderToStaticMarkup(<ReportView t={t} c={c} showActions />);
    expect(shown).toContain("Do the thing");
  });
});
