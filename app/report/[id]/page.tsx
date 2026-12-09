import Link from "next/link";
import { notFound } from "next/navigation";
import { currentUser } from "../../../src/supabase/server";
import { ReportView } from "../../../src/report/ReportView";
import type { ReportTelemetry } from "../../../src/report/build";
import type { ReportContent } from "../../../src/report/content";
import { PrintButton } from "./print-button";

export const dynamic = "force-dynamic";

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { sb, profile } = await currentUser();
  const isSS = profile?.role === "silverstone";
  // Clients read through client_reports (migration 0015): only their company's published reports, and section 07
  // (actions and recommendations) left out of the data until Silverstone approves it.
  const { data: r } = await sb.from(isSS ? "reports" : "client_reports").select("id, station_id, status, telemetry, content, actions_approved").eq("id", id).maybeSingle();
  if (!r?.telemetry) notFound();
  const { data: st } = await sb.from("stations").select("key, name").eq("id", r.station_id).maybeSingle();
  if (!st) notFound();
  const t = r.telemetry as ReportTelemetry;
  const c = { ...(r.content as ReportContent), actions: (r.content as ReportContent).actions ?? [], recs: (r.content as ReportContent).recs ?? [] };
  return (
    <>
      <div className="rtoolbar">
        <div className="row">
          <Link href={isSS ? "/admin/reports" : "/portal"} className="muted">← {isSS ? "Reports" : "All reports"}</Link>
          <Link href={`/station/${st.key}`} className="muted">Month to date</Link>
          {isSS && <Link href={`/admin/reports/${r.id}`}>Edit</Link>}
          {isSS && r.status !== "published" && <span className="chip warn">Draft: not visible to the client</span>}
        </div>
        <div className="row">
          <span className="muted" style={{ fontSize: 12 }}>In the print dialog choose “Save as PDF”.</span>
          <PrintButton />
        </div>
      </div>
      <ReportView t={t} c={c} showActions={r.actions_approved} />
    </>
  );
}
