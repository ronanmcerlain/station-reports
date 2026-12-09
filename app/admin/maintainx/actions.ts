"use server";
import { revalidatePath } from "next/cache";
import { currentUser } from "../../../src/supabase/server";
import { supabaseAdmin } from "../../../src/supabase/admin";
import { maintainxFromEnv } from "../../../src/maintainx/client";
import { syncHours } from "../../../src/maintainx/hours";
import { toDetail, type WoDetail } from "../../../src/maintainx/detail";

async function requireSS() {
  const { profile } = await currentUser();
  if (profile?.role !== "silverstone") throw new Error("Silverstone staff only.");
}

export async function saveLink(genId: string, assetId: string, meterId: string, sync: boolean): Promise<{ ok?: string; error?: string }> {
  await requireSS();
  const num = (v: string) => (v.trim() ? Number(v.trim()) : null);
  const a = num(assetId), m = num(meterId);
  if ((a != null && !Number.isInteger(a)) || (m != null && !Number.isInteger(m))) return { error: "IDs are whole numbers from MaintainX." };
  if (sync && m == null) return { error: "Add the hours meter ID before turning on sync." };
  const { error } = await supabaseAdmin().from("generators").update({ maintainx_asset_id: a, maintainx_meter_id: m, maintainx_sync_hours: sync }).eq("id", genId);
  if (error) return { error: error.message };
  revalidatePath("/admin/maintainx");
  return { ok: "Saved" };
}

/** Send hours now for the sets with sync on (same as the 00:20 daily run). */
export async function sendHoursNow(): Promise<{ ok?: string; error?: string }> {
  await requireSS();
  try {
    const admin = supabaseAdmin();
    const r = await syncHours(admin, maintainxFromEnv());
    await admin.from("maintainx_syncs").insert({ sent: r.sent, skipped: r.skipped, finished_at: new Date().toISOString() });
    revalidatePath("/admin/maintainx");
    return { ok: `Sent ${r.sent} reading(s) for ${r.considered} set(s) with sync on${r.skipped.length ? `; ${r.skipped.length} skipped` : ""}.` };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Full detail of one work order for the expandable row (procedure answers, photos, parts, comments). */
export async function workOrderDetail(id: number): Promise<{ detail?: WoDetail; error?: string }> {
  await requireSS();
  if (!Number.isInteger(id) || id <= 0) return { error: "Unknown work order." };
  try {
    const mx = maintainxFromEnv();
    const [w, names, comments] = await Promise.all([mx.workOrder(id), mx.userNames(), mx.comments(id).catch(() => [])]);
    // Only work orders on assets linked to a station.
    const { data } = await supabaseAdmin().from("generators").select("id").eq("maintainx_asset_id", w.assetId ?? -1).limit(1);
    if (!data?.length) return { error: "That work order isn't on a linked generator." };
    return { detail: toDetail(w, names, comments) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
