"use server";
import { revalidatePath } from "next/cache";
import { currentUser } from "../../../src/supabase/server";
import { supabaseAdmin } from "../../../src/supabase/admin";

export interface CurvePoint { pct: number; lph?: number | null; kwhPerL?: number | null }

async function requireSS() {
  const { profile } = await currentUser();
  if (profile?.role !== "silverstone") throw new Error("Silverstone staff only.");
}

/** Create or update a curve. Renaming carries over to the generators that use it. */
export async function saveCurve(originalName: string | null, name: string, source: string, points: CurvePoint[]): Promise<{ ok?: string; error?: string }> {
  await requireSS();
  const n = name.trim();
  if (!n) return { error: "Give the curve a name, e.g. Himoinsa HRYW-1275 D5/6 (PRP 50 Hz)." };
  const clean = points
    .filter((p) => Number.isFinite(Number(p.pct)) && (Number(p.lph) > 0 || Number(p.kwhPerL) > 0))
    .map((p) => (Number(p.lph) > 0 ? { pct: Number(p.pct), lph: Number(p.lph) } : { pct: Number(p.pct), kwhPerL: Number(p.kwhPerL) }))
    .sort((a, b) => a.pct - b.pct);
  if (!clean.length) return { error: "Enter at least one point: a load % with litres per hour (or kWh/L)." };
  if (new Set(clean.map((p) => p.pct)).size !== clean.length) return { error: "Each load % can appear only once." };
  if (clean.some((p) => p.pct <= 0 || p.pct > 120)) return { error: "Load % must be between 1 and 120." };
  const admin = supabaseAdmin();
  const row = { model: n, points: clean, source: source.trim() || null, updated_at: new Date().toISOString() };
  const { error } = originalName
    ? await admin.from("fuel_curves").update(row).eq("model", originalName)
    : await admin.from("fuel_curves").insert(row);
  if (error) return { error: /duplicate/i.test(error.message) ? "A curve with that name already exists." : error.message };
  revalidatePath("/admin/fuel-curves");
  return { ok: "Saved. Dashboards use it straight away; refresh a report's figures to apply it there." };
}

export async function deleteCurve(name: string): Promise<{ ok?: string; error?: string }> {
  await requireSS();
  const admin = supabaseAdmin();
  const { count } = await admin.from("generators").select("id", { count: "exact", head: true }).eq("fuel_curve", name);
  if (count) return { error: `${count} generator(s) use this curve. Change them to another curve or to ECU first.` };
  const { error } = await admin.from("fuel_curves").delete().eq("model", name);
  if (error) return { error: error.message };
  revalidatePath("/admin/fuel-curves");
  return { ok: "Deleted." };
}

/** Assign a curve to many generators at once (or switch them back to ECU when curve is null). */
export async function assignCurve(generatorIds: string[], curve: string | null): Promise<{ ok?: string; error?: string }> {
  await requireSS();
  if (!generatorIds.length) return { error: "Tick at least one generator." };
  const { error } = await supabaseAdmin().from("generators")
    .update(curve ? { fuel_source: "estimate", fuel_curve: curve } : { fuel_source: "meter", fuel_curve: null }).in("id", generatorIds);
  if (error) return { error: error.message };
  revalidatePath("/admin/fuel-curves");
  return { ok: curve ? `${generatorIds.length} generator(s) now estimate fuel with “${curve}”.` : `${generatorIds.length} generator(s) now use ECU fuel.` };
}
