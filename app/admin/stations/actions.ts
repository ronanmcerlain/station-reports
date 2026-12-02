"use server";
import { revalidatePath } from "next/cache";
import { currentUser } from "../../../src/supabase/server";
import { supabaseAdmin } from "../../../src/supabase/admin";

export interface GenForm { label: string; asset: string; comap_unit_name: string; kva: number; role: string; fuel_factor: number; model: string; engine: string; alternator: string; active: boolean }
export interface StationForm {
  id?: string; key: string; name: string; client_id: string; site: string; doc_prefix: string;
  benchmark_point_pct: number; benchmark_kwh_per_l: number | null; benchmark_spec: string; commissioned_on: string; intro: string; active: boolean;
  generators: GenForm[];
}

export async function saveStation(f: StationForm): Promise<{ ok?: string; error?: string; key?: string }> {
  const { profile } = await currentUser();
  if (profile?.role !== "silverstone") return { error: "Silverstone staff only." };
  const key = f.key.trim().toLowerCase();
  if (!/^[a-z0-9-]{2,40}$/.test(key)) return { error: "Short code: 2–40 lower-case letters, numbers or hyphens, e.g. garden-well." };
  if (!f.name.trim()) return { error: "Enter the station name." };
  if (!f.client_id) return { error: "Choose the client." };
  if (!f.doc_prefix.trim()) return { error: "Enter the EN job number (or TBC)." };
  const gens = f.generators.filter((g) => g.label.trim() || g.comap_unit_name);
  const labels = new Set<string>();
  for (const g of gens) {
    if (!g.label.trim()) return { error: "Every generator needs a label, e.g. G1." };
    if (labels.has(g.label.trim())) return { error: `Generator label ${g.label} is used twice.` };
    labels.add(g.label.trim());
    if (!g.comap_unit_name) return { error: `${g.label}: choose its ComAp unit.` };
    if (!(Number(g.kva) > 0)) return { error: `${g.label}: enter the prime rating in kVA.` };
    if (!(Number(g.fuel_factor) > 0)) return { error: `${g.label}: fuel correction must be above 0 (1 = none).` };
  }
  if (f.active && !gens.some((g) => g.active)) return { error: "An active station needs at least one active generator." };

  const admin = supabaseAdmin();
  const row = {
    key, name: f.name.trim(), client_id: f.client_id, site: f.site.trim() || null, doc_prefix: f.doc_prefix.trim(),
    benchmark_point_pct: Number(f.benchmark_point_pct) || 50, benchmark_kwh_per_l: f.benchmark_kwh_per_l ? Number(f.benchmark_kwh_per_l) : null,
    benchmark_spec: f.benchmark_spec.trim() || null, commissioned_on: f.commissioned_on || null, intro: f.intro.trim() || null, active: f.active,
  };
  const { data: st, error } = f.id
    ? await admin.from("stations").update(row).eq("id", f.id).select("id").single()
    : await admin.from("stations").insert(row).select("id").single();
  if (error || !st) return { error: /duplicate/i.test(error?.message ?? "") ? "That short code is already used by another station." : error?.message ?? "Couldn't save." };

  // Upsert generators by label; ones removed from the form are kept but made inactive (their history stays).
  const { data: existing } = await admin.from("generators").select("id, label").eq("station_id", st.id);
  const up = gens.map((g, i) => ({
    station_id: st.id, label: g.label.trim(), asset: g.asset.trim() || g.label.trim(), comap_unit_name: g.comap_unit_name, kva: Number(g.kva),
    role: g.role || "Duty", fuel_factor: Number(g.fuel_factor) || 1, model: g.model.trim() || null, engine: g.engine.trim() || null,
    alternator: g.alternator.trim() || null, sort: i + 1, active: g.active,
  }));
  if (up.length) {
    const { error: gErr } = await admin.from("generators").upsert(up, { onConflict: "station_id,label" });
    if (gErr) return { error: `Station saved, but generators failed: ${gErr.message}` };
  }
  const removed = (existing ?? []).filter((e) => !labels.has(e.label)).map((e) => e.id);
  if (removed.length) await admin.from("generators").update({ active: false }).in("id", removed);

  revalidatePath("/admin/stations");
  revalidatePath(`/admin/stations/${key}`);
  return { ok: f.active ? "Saved. Data starts loading on the next 15-minute update." : "Saved as a draft (not active).", key };
}
