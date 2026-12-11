import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FleetResult, GenResult } from "./calc.ts";
import { addDays, dayGaps, perthDayStart } from "./days.ts";
import { periodFromDays, withStops, type StationDay } from "./period.ts";
import { loadCurves } from "./curves.ts";

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export interface ReportGen extends GenResult { label: string; asset: string; model: string | null; engine: string | null; alternator: string | null; kva: number; role: string }
export interface ReportTelemetry {
  station: { key: string; name: string; client: string; site: string | null; docPrefix: string; primeFactor: number; benchmarkPointPct: number; benchmarkKwhPerL: number | null; benchmarkSpec: string | null };
  period: { year: number; month: number; label: string; range: string; calHours: number; daysExpected: number; daysMissing: string[]; partFrom: string | null; /** Days with telemetry gaps, e.g. "7 Nov: G1 0%, G2 0%". */ gaps?: string[] };
  docNo: string;
  gens: ReportGen[];
  fleet: FleetResult;
  prior: { label: string; fleet: FleetResult } | null;
  generatedAt: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Build a month's report figures from stored station days. */
export async function buildMonthTelemetry(admin: SupabaseClient, stationId: string, year: number, month: number): Promise<ReportTelemetry> {
  const { data: st, error } = await admin.from("stations")
    .select("key, name, site, doc_prefix, prime_factor, benchmark_point_pct, benchmark_kwh_per_l, benchmark_spec, commissioned_on, clients(name), generators(label, asset, model, engine, alternator, kva, role, fuel_source, fuel_curve, sort, active)")
    .eq("id", stationId).single();
  if (error || !st) throw new Error(error?.message ?? "Station not found");
  const gens = (st.generators as { label: string; asset: string; model: string | null; engine: string | null; alternator: string | null; kva: number; role: string; fuel_source: string; fuel_curve: string | null; sort: number; active: boolean }[])
    .filter((g) => g.active).sort((a, b) => a.sort - b.sort);
  const pf = Number(st.prime_factor);
  const curves = await loadCurves(admin, gens.filter((g) => g.fuel_source === "estimate").map((g) => g.fuel_curve ?? g.model));
  const pgens = gens.map((g) => ({ label: g.label, primeKw: Number(g.kva) * pf, fuelFactor: 1, fuelCurve: g.fuel_source === "estimate" ? curves.get(g.fuel_curve ?? g.model ?? "") ?? null : null }));

  const first = `${year}-${pad(month)}-01`;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  // A station commissioned part-way through the month reports from its commissioning date.
  const partFrom = st.commissioned_on && st.commissioned_on > first && st.commissioned_on <= `${year}-${pad(month)}-${pad(daysInMonth)}` ? st.commissioned_on as string : null;
  const startDay = partFrom ?? first;
  const nDays = daysInMonth - (partFrom ? Number(partFrom.slice(8)) - 1 : 0);

  const load = async (from: string, n: number) => {
    const to = addDays(from, n - 1);
    const { data } = await admin.from("station_days").select("day, gens, complete, as_of").eq("station_id", stationId).gte("day", from).lte("day", to).order("day");
    const map = new Map(((data ?? []) as StationDay[]).map((d) => [d.day, d]));
    const days = Array.from({ length: n }, (_, i) => { const day = addDays(from, i); return map.get(day) ?? { day, gens: {}, complete: false, as_of: "" }; });
    const labels = gens.map((g) => g.label);
    // A set that was stopped (run-hours counter unchanged) isn't a gap, even if it sent nothing.
    const gaps = withStops(days, labels).map((d) => ({ day: d.day, g: dayGaps(d, labels) })).filter((x) => x.g.length);
    const incomplete = days.filter((d) => !d.complete).map((d) => d.day);
    const missing = [...new Set([...incomplete, ...gaps.map((x) => x.day)])].sort();
    return { days, missing, incomplete, gaps: gaps.map((x) => `${Number(x.day.slice(8))} ${MONTHS[Number(x.day.slice(5, 7)) - 1].slice(0, 3)}: ${x.g.join(", ")}`) };
  };

  const cur = await load(startDay, nDays);
  const res = periodFromDays(cur.days, pgens, nDays * 1440, perthDayStart(startDay));

  // Prior month: from stored days when complete, otherwise from last month's report.
  const py = month === 1 ? year - 1 : year, pm = month === 1 ? 12 : month - 1;
  const pDays = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  let prior: ReportTelemetry["prior"] = null;
  if (!st.commissioned_on || st.commissioned_on <= `${py}-${pad(pm)}-01`) {
    const p = await load(`${py}-${pad(pm)}-01`, pDays);
    // Every day fetched and finished; gaps are allowed (totals come from the counters either side).
    if (!p.incomplete.length) prior = { label: `${MONTHS[pm - 1]} ${py}`, fleet: periodFromDays(p.days, pgens, pDays * 1440, perthDayStart(`${py}-${pad(pm)}-01`)).fleet };
  }
  if (!prior) {
    const { data: prev } = await admin.from("reports").select("telemetry").eq("station_id", stationId).eq("year", py).eq("month", pm).maybeSingle();
    const t = prev?.telemetry as ReportTelemetry | undefined;
    if (t?.fleet) prior = { label: `${MONTHS[pm - 1]} ${py}`, fleet: t.fleet };
  }

  const fromDay = Number(startDay.slice(8));
  return {
    station: {
      key: st.key, name: st.name, client: (st.clients as unknown as { name: string } | null)?.name ?? "", site: st.site, docPrefix: st.doc_prefix,
      primeFactor: pf, benchmarkPointPct: Number(st.benchmark_point_pct), benchmarkKwhPerL: st.benchmark_kwh_per_l == null ? null : Number(st.benchmark_kwh_per_l), benchmarkSpec: st.benchmark_spec,
    },
    period: {
      year, month, label: `${MONTHS[month - 1]} ${year}`, range: `${fromDay}–${daysInMonth} ${MONTHS[month - 1]} ${year}`,
      calHours: nDays * 24, daysExpected: nDays, daysMissing: cur.missing, partFrom, gaps: cur.gaps,
    },
    docNo: `${st.doc_prefix}-RPT-EOM-${year}${pad(month)}`,
    gens: res.gens.map((g, i) => ({ ...g, label: gens[i].label, asset: gens[i].asset, model: gens[i].model, engine: gens[i].engine, alternator: gens[i].alternator, kva: Number(gens[i].kva), role: gens[i].role })),
    fleet: res.fleet,
    prior,
    generatedAt: new Date().toISOString(),
  };
}
