import { notFound } from "next/navigation";
import { clientFromEnv, type Unit } from "../../../../src/comap/client";
import { supabaseAdmin } from "../../../../src/supabase/admin";
import { StationEditor } from "./form";
import type { StationForm } from "../actions";

export const dynamic = "force-dynamic";
let unitsCache: { at: number; units: Unit[] } | null = null;

export default async function EditStation({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const admin = supabaseAdmin();
  const [{ data: clients }, { data: st }, { data: assigned }, { data: curves }] = await Promise.all([
    admin.from("clients").select("id, name").order("name"),
    key === "new" ? Promise.resolve({ data: null }) : admin.from("stations").select("*, generators(*)").eq("key", key).maybeSingle(),
    admin.from("generators").select("comap_unit_name, label, active, stations(key, name)").eq("active", true),
    admin.from("fuel_curves").select("model").order("model"),
  ]);
  if (key !== "new" && !st) notFound();
  let units: string[] = [], unitsError: string | null = null;
  try {
    if (!unitsCache || Date.now() - unitsCache.at > 10 * 60_000) unitsCache = { at: Date.now(), units: await clientFromEnv().units() };
    units = unitsCache.units.map((u) => u.name.trim()).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  } catch (e) { unitsError = (e as Error).message; }

  const usedBy: Record<string, string> = {};
  for (const a of assigned ?? []) { const s = a.stations as unknown as { key: string; name: string }; if (s.key !== key) usedBy[a.comap_unit_name] = `${s.name} ${a.label}`; }

  const initial: StationForm = st
    ? {
        id: st.id, key: st.key, name: st.name, client_id: st.client_id, site: st.site ?? "", doc_prefix: st.doc_prefix,
        benchmark_point_pct: Number(st.benchmark_point_pct), benchmark_kwh_per_l: st.benchmark_kwh_per_l == null ? null : Number(st.benchmark_kwh_per_l),
        benchmark_spec: st.benchmark_spec ?? "", commissioned_on: st.commissioned_on ?? "", intro: st.intro ?? "", active: st.active,
        latitude: st.latitude == null ? "" : String(Number(st.latitude)), longitude: st.longitude == null ? "" : String(Number(st.longitude)),
        generators: ((st.generators ?? []) as Record<string, unknown>[]).sort((a, b) => Number(a.sort) - Number(b.sort)).map((g) => ({
          label: String(g.label), asset: String(g.asset ?? ""), comap_unit_name: String(g.comap_unit_name), kva: Number(g.kva), role: String(g.role),
          fuel_source: String(g.fuel_source ?? "meter"), fuel_curve: String(g.fuel_curve ?? ""), model: String(g.model ?? ""), engine: String(g.engine ?? ""), alternator: String(g.alternator ?? ""), active: Boolean(g.active),
        })),
      }
    : { key: "", name: "", client_id: "", site: "", doc_prefix: "", benchmark_point_pct: 50, benchmark_kwh_per_l: null, benchmark_spec: "", commissioned_on: "", intro: "", active: false, latitude: "", longitude: "", generators: [] };

  return (
    <>
      <div><span className="eyebrow">Silverstone admin · Stations</span><h1>{st ? `${st.name} Power Station` : "Add a station"}</h1></div>
      {unitsError && <section className="card"><p style={{ margin: 0, color: "var(--red)" }}>Couldn&apos;t load the ComAp unit list: {unitsError}</p></section>}
      <StationEditor initial={initial} clients={clients ?? []} units={units} usedBy={usedBy} curves={(curves ?? []).map((c) => c.model as string)} />
    </>
  );
}
