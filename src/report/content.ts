import type { ReportTelemetry } from "./build.ts";
import { loadStatus } from "./status.ts";

export interface ReportContent {
  intro: string;
  availabilityPct: number;
  keyPoints: string;          // one point per line
  loadComm: string; fuelComm: string; emisComm: string; momComm: string;
  hse: { inj: number; lti: number; env: number; nm: number; obs: number };
  omhse: { item: string; status: string; detail: string }[];
  actions: { action: string; resp: string; status: string; due: string }[];
  recs: { title: string; text: string }[];
  doc: { rev: string; issueDate: string; prepared: string; reviewed: string; approved: string };
}

const n = (v: number | null | undefined, d = 0) => (v == null || !Number.isFinite(v) ? "–" : v.toLocaleString("en-AU", { minimumFractionDigits: d, maximumFractionDigits: d }));
const chg = (a: number | null | undefined, b: number | null | undefined) => (a == null || b == null || !b ? null : ((a - b) / Math.abs(b)) * 100);

export const OMHSE_ITEMS = ["Scheduled maintenance", "Unplanned maintenance & faults", "Health & safety", "Environment", "Power station outages", "Staff movements"];

/** Draft content: key points from the figures, carry-forward from last month's report where it exists. */
export function draftContent(t: ReportTelemetry, intro: string | null, prev: ReportContent | null): ReportContent {
  const f = t.fleet, p = t.prior?.fleet;
  const pts: string[] = [];
  pts.push(`${n(f.kwh)} kWh generated over ${n(f.runHours, 1)} engine hours${p ? ` (${fmtChg(chg(f.kwh, p.kwh))} on ${t.prior!.label.split(" ")[0]})` : ""}. Average site load was ${n(f.avgSiteKw)} kW and peak demand ${n(f.peakSiteKw)} kW.`);
  if (f.kwhPerL != null) {
    const bm = t.station.benchmarkKwhPerL;
    pts.push(`Fleet efficiency ${n(f.kwhPerL, 2)} kWh/L${bm ? `, ${n((f.kwhPerL / bm) * 100, 0)}% of the ${t.station.benchmarkPointPct}% PRP benchmark (${n(bm, 2)} kWh/L)` : ""}${p?.kwhPerL ? `; ${fmtChg(chg(f.kwhPerL, p.kwhPerL))} on last month` : ""}.`);
  }
  pts.push(`Scope 1 emissions ${n(f.scope1T, 1)} t CO₂-e (${n(f.scope1T + f.scope3T, 1)} t including Scope 3); Scope 1 intensity ${n(f.intensityKgPerMWh)} kg CO₂-e/MWh.`);
  const flagged = t.gens.filter((g) => g.runHours && ["warn", "fail"].includes(loadStatus(g.avgPctPrime, g.role).cls));
  if (flagged.length) pts.push(`${flagged.map((g) => `${g.label} (${g.asset})`).join(", ")} flagged ${flagged.map((g) => loadStatus(g.avgPctPrime, g.role).text.toLowerCase()).filter((v, i, a) => a.indexOf(v) === i).join(" / ")}: average ${flagged.map((g) => `${n(g.avgPctPrime, 0)}%`).join(", ")} of prime.`);
  else pts.push("No generators flagged: all running sets averaged within the 30–70% PRP band.");
  if (t.period.daysMissing.length) pts.push(`Telemetry incomplete for ${t.period.daysMissing.length} day(s); figures for those days may be understated.`);

  const openActions = (prev?.actions ?? []).filter((a) => !/closed/i.test(a.status));
  return {
    intro: intro ?? prev?.intro ?? "",
    availabilityPct: 100,
    keyPoints: pts.join("\n"),
    loadComm: "", fuelComm: "", emisComm: "", momComm: t.prior ? "" : "This is the first monthly report for the station, so there is no prior month to compare.",
    hse: { inj: 0, lti: 0, env: 0, nm: 0, obs: 0 },
    omhse: OMHSE_ITEMS.map((item) => ({ item, status: item === "Scheduled maintenance" || item === "Staff movements" ? "" : "Nil", detail: "" })),
    actions: openActions,
    recs: prev?.recs ?? [],
    doc: { rev: "0", issueDate: "", prepared: prev?.doc.prepared ?? "", reviewed: prev?.doc.reviewed ?? "", approved: prev?.doc.approved ?? "" },
  };
}

function fmtChg(c: number | null): string {
  if (c == null) return "no comparison";
  return `${c >= 0 ? "up" : "down"} ${Math.abs(c).toFixed(1)}%`;
}
