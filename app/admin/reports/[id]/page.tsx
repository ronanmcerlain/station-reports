import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseAdmin } from "../../../../src/supabase/admin";
import type { ReportTelemetry } from "../../../../src/report/build";
import type { ReportContent } from "../../../../src/report/content";
import { ReportEditor } from "./editor";

export const dynamic = "force-dynamic";

export default async function ReviewReport({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: r } = await supabaseAdmin().from("reports").select("id, status, telemetry, content, actions_approved, year, month").eq("id", id).maybeSingle();
  if (!r) notFound();
  const t = r.telemetry as ReportTelemetry;
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "end" }}>
        <div><span className="eyebrow">Silverstone admin · Review</span><h1>{t.station.name} · {t.period.label}</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>{t.docNo} · {t.station.client}{t.period.daysMissing.length ? ` · ${t.period.daysMissing.length} day(s) of data missing` : ""}</p></div>
        <div className="row"><Link href={`/admin/reports?month=${r.year}-${String(r.month).padStart(2, "0")}`} className="muted">← All reports</Link><Link href={`/report/${r.id}`} target="_blank">Preview report ↗</Link></div>
      </div>
      <ReportEditor id={r.id} initial={r.content as ReportContent} status={r.status} actionsApproved={r.actions_approved} keyFigures={{
        kwh: t.fleet.kwh, hours: t.fleet.runHours, fuel: t.fleet.fuelL, eff: t.fleet.kwhPerL, peak: t.fleet.peakSiteKw, s1: t.fleet.scope1T,
      }} />
    </>
  );
}
