"use server";
import { revalidatePath } from "next/cache";
import { currentUser } from "../../../src/supabase/server";
import { supabaseAdmin } from "../../../src/supabase/admin";
import { buildMonthTelemetry } from "../../../src/report/build";
import { draftContent, type ReportContent } from "../../../src/report/content";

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
