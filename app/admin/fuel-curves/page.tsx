import { supabaseAdmin } from "../../../src/supabase/admin";
import { FuelCurvesEditor, type Curve, type GenRow } from "./editor";

export const dynamic = "force-dynamic";

export default async function FuelCurves() {
  const admin = supabaseAdmin();
  const [{ data: curves }, { data: gens }] = await Promise.all([
    admin.from("fuel_curves").select("model, points, source, updated_at").order("model"),
    admin.from("generators").select("id, label, asset, kva, model, fuel_source, fuel_curve, sort, stations(name)").eq("active", true),
  ]);
  const rows: GenRow[] = (gens ?? []).map((g) => ({
    id: g.id, station: (g.stations as unknown as { name: string } | null)?.name ?? "", label: g.label, asset: g.asset, kva: Number(g.kva),
    model: g.model ?? "", curve: g.fuel_source === "estimate" ? g.fuel_curve ?? g.model ?? "" : null, sort: g.sort,
  })).sort((a, b) => a.station.localeCompare(b.station) || a.sort - b.sort);
  return (
    <>
      <div><span className="eyebrow">Silverstone admin</span><h1>Fuel curves</h1>
        <p className="muted" style={{ margin: "6px 0 0", maxWidth: "80ch" }}>
          Only engines with an ECU meter fuel reasonably accurately. For other sets, fuel is estimated from each minute&apos;s load using a fuel curve
          (litres per hour at % of prime), and shown as <strong>Estimated Value</strong>. Set up curves from the spec sheet, then choose which generators use them.
        </p></div>
      <FuelCurvesEditor curves={(curves ?? []) as Curve[]} gens={rows} />
    </>
  );
}
