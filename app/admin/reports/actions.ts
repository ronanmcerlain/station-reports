"use server";
import { revalidatePath } from "next/cache";
import { currentUser } from "../../../src/supabase/server";
import { supabaseAdmin } from "../../../src/supabase/admin";
import { buildMonthTelemetry } from "../../../src/report/build";
import { draftContent, type ReportContent } from "../../../src/report/content";
import { completedInPeriod, maintainxFromEnv } from "../../../src/maintainx/client";
import { applyWorkOrders, workOrderSection } from "../../../src/maintainx/report";
import { perthMonth } from "../../../src/report/calc";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Section 06 text from the station's MaintainX work orders completed in the month. */
async function stationWorkOrders(admin: SupabaseClient, stationId: string, year: number, month: number) {
  const { data: gens } = await admin.from("generators").select("label, asset, maintainx_asset_id").eq("station_id", stationId).eq("active", true).not("maintainx_asset_id", "is", null);
  const byAsset = new Map((gens ?? []).map((g) => [Number(g.maintainx_asset_id), `${g.label} (${g.asset})`]));
  if (!byAsset.size) return null;
  const { start, end } = perthMonth(year, month);
  const wos = await maintainxFromEnv().workOrders([...byAsset.keys()], start);
  return workOrderSection(completedInPeriod(wos, start, end), byAsset);
}

async function requireSS() {
  const { user, profile } = await currentUser();
  if (profile?.role !== "silverstone") throw new Error("Silverstone staff only.");
  return user!;
}

/** Create the month's draft, or refresh its figures (Silverstone's text is kept). */
export async function generateReport(stationId: string, year: number, month: number): Promise<{ ok?: string; error?: string; id?: string }> {
  await requireSS();
  const admin = supabaseAdmin();
  try {
    const t = await buildMonthTelemetry(admin, stationId, year, month);
    const { data: existing } = await admin.from("reports").select("id, content, status").eq("station_id", stationId).eq("year", year).eq("month", month).maybeSingle();
    if (existing?.status === "published") {
      await admin.from("reports").update({ telemetry: t, imported_at: new Date().toISOString() }).eq("id", existing.id);
      revalidatePath("/admin/reports");
      return { ok: "Figures refreshed on the published report.", id: existing.id };
    }
    let content = existing?.content as ReportContent | undefined;
    if (!content || !Object.keys(content).length) {
      const py = month === 1 ? year - 1 : year, pm = month === 1 ? 12 : month - 1;
      const [{ data: prev }, { data: st }] = await Promise.all([
        admin.from("reports").select("content").eq("station_id", stationId).eq("year", py).eq("month", pm).maybeSingle(),
        admin.from("stations").select("intro").eq("id", stationId).single(),
      ]);
      content = draftContent(t, st?.intro ?? null, (prev?.content as ReportContent) ?? null);
      // Pre-fill maintenance from MaintainX; carry on without it if MaintainX isn't reachable.
      try { const s = await stationWorkOrders(admin, stationId, year, month); if (s) content.omhse = applyWorkOrders(content.omhse, s); }
      catch (e) { console.error("[maintainx] work orders:", (e as Error).message); }
    }
    const { data, error } = await admin.from("reports").upsert(
      { station_id: stationId, year, month, telemetry: t, content, imported_at: new Date().toISOString(), status: existing?.status ?? "draft" },
      { onConflict: "station_id,year,month" }).select("id").single();
    if (error) return { error: error.message };
    revalidatePath("/admin/reports");
    const warn = t.period.daysMissing.length ? ` ${t.period.daysMissing.length} day(s) of data are missing or incomplete.` : "";
    return { ok: (existing ? "Figures refreshed." : "Draft created.") + warn, id: data.id };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function saveContent(id: string, content: ReportContent): Promise<{ ok?: string; error?: string }> {
  await requireSS();
  const { error } = await supabaseAdmin().from("reports").update({ content, issue_date: content.doc.issueDate || null }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath(`/admin/reports/${id}`);
  return { ok: "Saved." };
}

/** Approve Actions & Recommendations (section 07). Published reports show it once approved. */
export async function setActionsApproved(id: string, approved: boolean): Promise<{ ok?: string; error?: string }> {
  const user = await requireSS();
  const { error } = await supabaseAdmin().from("reports").update({
    actions_approved: approved,
    approved_at: approved ? new Date().toISOString() : null, approved_by: approved ? user.id : null,
  }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath(`/admin/reports/${id}`);
  return { ok: approved ? "Actions & Recommendations approved." : "Approval withdrawn." };
}

/** Publish to the client now (the 3rd-of-month schedule will do this automatically later) or take it back. */
export async function setPublished(id: string, publish: boolean): Promise<{ ok?: string; error?: string }> {
  await requireSS();
  const { error } = await supabaseAdmin().from("reports").update(
    publish ? { status: "published", published_at: new Date().toISOString() } : { status: "draft", published_at: null }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath(`/admin/reports/${id}`);
  revalidatePath("/admin/reports");
  return { ok: publish ? "Published: the client can now see this report." : "Unpublished: hidden from the client." };
}

/** Work orders completed in the report's month, as section 06 rows (the editor applies them). */
export async function maintainxWorkOrders(id: string): Promise<{ scheduled?: { status: string; detail: string } | null; unplanned?: { status: string; detail: string } | null; count?: number; error?: string }> {
  await requireSS();
  const admin = supabaseAdmin();
  const { data: r } = await admin.from("reports").select("station_id, year, month").eq("id", id).single();
  if (!r) return { error: "Report not found." };
  try {
    const s = await stationWorkOrders(admin, r.station_id, r.year, r.month);
    if (!s) return { error: "None of this station's generators are linked to MaintainX assets (Admin → MaintainX)." };
    return s;
  } catch (e) {
    return { error: (e as Error).message };
  }
}
