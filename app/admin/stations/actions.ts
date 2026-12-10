"use server";
import { revalidatePath } from "next/cache";
import { currentUser } from "../../../src/supabase/server";
import { supabaseAdmin } from "../../../src/supabase/admin";
import { clientFromEnv } from "../../../src/comap/client";

export interface GenForm { label: string; asset: string; comap_unit_name: string; kva: number; role: string; fuel_source: string; fuel_curve: string; model: string; engine: string; alternator: string; active: boolean }
export interface StationForm {
  id?: string; key: string; name: string; client_id: string; site: string; doc_prefix: string;
  benchmark_point_pct: number; benchmark_kwh_per_l: number | null; benchmark_spec: string; commissioned_on: string; intro: string; active: boolean;
  /** Decimal degrees as typed; both blank = no location. */
  latitude: string; longitude: string;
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
    if (g.fuel_source === "estimate" && !g.fuel_curve) return { error: `${g.label}: choose a fuel curve, or set Fuel to ECU.` };
  }
  if (f.active && !gens.some((g) => g.active)) return { error: "An active station needs at least one active generator." };
  const latT = (f.latitude ?? "").trim(), lngT = (f.longitude ?? "").trim();
  if (!latT !== !lngT) return { error: "GPS: enter both latitude and longitude, or leave both blank." };
  const lat = latT ? Number(latT) : null, lng = lngT ? Number(lngT) : null;
  if (lat != null && (!Number.isFinite(lat) || Math.abs(lat) > 90)) return { error: "GPS latitude must be a decimal number between -90 and 90 (Western Australia is about -20 to -35)." };
  if (lng != null && (!Number.isFinite(lng) || Math.abs(lng) > 180)) return { error: "GPS longitude must be a decimal number between -180 and 180 (Western Australia is about 113 to 129)." };

  const admin = supabaseAdmin();
  const row = {
    key, name: f.name.trim(), client_id: f.client_id, site: f.site.trim() || null, doc_prefix: f.doc_prefix.trim(),
    benchmark_point_pct: Number(f.benchmark_point_pct) || 50, benchmark_kwh_per_l: f.benchmark_kwh_per_l ? Number(f.benchmark_kwh_per_l) : null,
    benchmark_spec: f.benchmark_spec.trim() || null, commissioned_on: f.commissioned_on || null, intro: f.intro.trim() || null, active: f.active,
    latitude: lat, longitude: lng,
  };
  const { data: st, error } = f.id
    ? await admin.from("stations").update(row).eq("id", f.id).select("id").single()
    : await admin.from("stations").insert(row).select("id").single();
  if (error || !st) return { error: /duplicate/i.test(error?.message ?? "") ? "That short code is already used by another station." : error?.message ?? "Couldn't save." };

  // Upsert generators by label; ones removed from the form are kept but made inactive (their history stays).
  const { data: existing } = await admin.from("generators").select("id, label").eq("station_id", st.id);
  const up = gens.map((g, i) => ({
    station_id: st.id, label: g.label.trim(), asset: g.asset.trim() || g.label.trim(), comap_unit_name: g.comap_unit_name, kva: Number(g.kva),
    role: g.role || "Duty", fuel_factor: 1, fuel_source: g.fuel_source === "estimate" ? "estimate" : "meter", fuel_curve: g.fuel_source === "estimate" ? g.fuel_curve || null : null, model: g.model.trim() || null, engine: g.engine.trim() || null,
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

const NOMINAL_POWER = "72D0295A-3E65-11DF-892C-D6A856D89593";

/** Read each controller's Nominal Power (kW) and suggest prime kVA = kW ÷ 0.8. Check against the nameplate. */
export async function ratingsFromComap(unitNames: string[]): Promise<{ kva?: Record<string, number>; error?: string }> {
  const { profile } = await currentUser();
  if (profile?.role !== "silverstone") return { error: "Silverstone staff only." };
  try {
    const client = clientFromEnv();
    const units = await client.units();
    const out: Record<string, number> = {};
    await Promise.all(unitNames.filter(Boolean).map(async (name) => {
      const u = units.find((x) => x.name.trim() === name);
      if (!u) return;
      const v = (await client.values(u.unitGuid, [NOMINAL_POWER]))[0];
      const kw = Number.parseFloat(String(v?.value ?? ""));
      if (Number.isFinite(kw) && kw > 0) out[name] = Math.round(kw / 0.8);
    }));
    return { kva: out };
  } catch (e) {
    return { error: `Couldn't read ratings from ComAp: ${(e as Error).message}` };
  }
}

/** Quick edit from the Stations list: name, client and site (EN) number. */
export async function updateStationBasics(id: string, name: string, clientId: string, docPrefix: string): Promise<{ ok?: string; error?: string }> {
  const { profile } = await currentUser();
  if (profile?.role !== "silverstone") return { error: "Silverstone staff only." };
  if (!name.trim()) return { error: "Enter a station name." };
  if (!clientId) return { error: "Choose a client." };
  if (!docPrefix.trim()) return { error: "Enter the site number (or TBC)." };
  const { error } = await supabaseAdmin().from("stations").update({ name: name.trim(), client_id: clientId, doc_prefix: docPrefix.trim().toUpperCase() }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/admin/stations");
  return { ok: "Saved" };
}

/** Rename a client company (shown on reports and in the portal). */
export async function renameClient(id: string, name: string): Promise<{ ok?: string; error?: string }> {
  const { profile } = await currentUser();
  if (profile?.role !== "silverstone") return { error: "Silverstone staff only." };
  if (!name.trim()) return { error: "Enter a name." };
  const { error } = await supabaseAdmin().from("clients").update({ name: name.trim() }).eq("id", id);
  if (error) return { error: /duplicate/i.test(error.message) ? "Another client already has that name." : error.message };
  revalidatePath("/admin/stations");
  return { ok: "Saved" };
}
