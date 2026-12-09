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
      <DataChecks t={t} />
      <ReportEditor id={r.id} initial={r.content as ReportContent} status={r.status} actionsApproved={r.actions_approved} keyFigures={{
        kwh: t.fleet.kwh, hours: t.fleet.runHours, fuel: t.fleet.fuelL, eff: t.fleet.kwhPerL, peak: t.fleet.peakSiteKw, s1: t.fleet.scope1T,
      }} />
    </>
  );
}

/** What the reviewer should know about the data behind the figures (not shown to the client). */
function DataChecks({ t }: { t: ReportTelemetry }) {
  const gaps = t.period.gaps ?? [];
  const noted = t.gens.filter((g) => g.notes?.length);
  const missingFuel = t.fleet.fuelMissingSets ?? [];
  if (!gaps.length && !noted.length && !missingFuel.length && !t.period.daysMissing.length) return null;
  return (
    <section className="card" style={{ borderColor: "var(--amber)" }}>
      <h2>Data checks</h2>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>For your review only. Figures already allow for these: counter steps that go backwards or jump are left out, and stretches without counter readings are filled from 1-minute telemetry. Refresh figures after ComAp catches up.</p>
      {gaps.length > 0 && <div style={{ fontSize: 13 }}><strong>Telemetry gaps ({gaps.length} day{gaps.length > 1 ? "s" : ""}, % of minutes with data):</strong> {gaps.join(" · ")}</div>}
      {!gaps.length && t.period.daysMissing.length > 0 && <div style={{ fontSize: 13 }}><strong>Days not yet complete:</strong> {t.period.daysMissing.join(", ")}</div>}
      {missingFuel.length > 0 && <div style={{ fontSize: 13 }}><strong>No fuel figure:</strong> {missingFuel.join(", ")}. Left out of fleet efficiency and intensity; fuel and emissions totals are understated.</div>}
      {noted.map((g) => <div key={g.label} style={{ fontSize: 13 }}><strong>{g.label} ({g.asset}):</strong> {g.notes!.join("; ")}</div>)}
    </section>
  );
}
