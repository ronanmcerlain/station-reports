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
  // Row-level security: clients only get published reports for their own company.
  const { data: r } = await sb.from("reports").select("id, status, telemetry, content, actions_approved, stations(key, name)").eq("id", id).maybeSingle();
  if (!r?.telemetry) notFound();
  const t = r.telemetry as ReportTelemetry, c = r.content as ReportContent;
  const isSS = profile?.role === "silverstone";
  const st = r.stations as unknown as { key: string; name: string };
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
