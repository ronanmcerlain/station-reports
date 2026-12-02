"use client";
import { useState } from "react";
import type { MonthImport } from "../../../src/report/import";

type Expected = { fleet: Record<string, number>; gens: Record<string, Record<string, number>> } | null;
type Resp = { station?: { key: string; name: string }; result?: MonthImport; expected?: Expected; error?: string };

const fmt = (v: number | null | undefined, d = 0) => (v == null || !Number.isFinite(v) ? "–" : v.toLocaleString("en-AU", { minimumFractionDigits: d, maximumFractionDigits: d }));

function Diff({ calc, pdf, d = 0 }: { calc: number | null | undefined; pdf: number | undefined; d?: number }) {
  if (pdf == null) return <><td className="n">{fmt(calc, d)}</td><td className="n muted">–</td><td></td></>;
  if (calc == null) return <><td className="n">–</td><td className="n">{fmt(pdf, d)}</td><td><span className="chip fail">No data</span></td></>;
  const pct = pdf === 0 ? (calc === 0 ? 0 : 100) : ((calc - pdf) / Math.abs(pdf)) * 100;
  const cls = Math.abs(pct) <= 1 ? "ok" : Math.abs(pct) <= 5 ? "warn" : "fail";
  return <><td className="n">{fmt(calc, d)}</td><td className="n">{fmt(pdf, d)}</td><td><span className={`chip ${cls}`}>{pct >= 0 ? "+" : ""}{pct.toFixed(1)}%</span></td></>;
}

export default function ImportPage() {
  const [station, setStation] = useState("gw");
  const [month, setMonth] = useState("2026-10");
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<Resp | null>(null);

  async function run() {
    setBusy(true); setData(null);
    try {
      const r = await fetch(`/api/admin/import?station=${station}&month=${month}`, { cache: "no-store" });
      const text = await r.text();
      try { setData(JSON.parse(text)); }
      catch { setData({ error: r.status === 504 ? "The import took too long and the server stopped it." : `The server replied with HTTP ${r.status}.` }); }
    } catch { setData({ error: "Couldn't reach the server. Check your connection and try again." }); }
    finally { setBusy(false); }
  }

  function download() {
    if (!data?.result) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = `import-${station}-${month}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const r = data?.result, f = r?.fleet, ex = data?.expected;
  return (
    <>
      <div>
        <span className="eyebrow">Silverstone admin</span>
        <h1>Monthly import check</h1>
        <p className="muted" style={{ margin: "6px 0 0", maxWidth: "75ch" }}>
          Pulls a month of ComAp history for a station and calculates the report figures. For October 2026 it compares them
          with the issued PDF. Nothing is saved.
        </p>
      </div>

      <section className="card">
        <div className="row">
          <div style={{ display: "grid", gap: 4 }}>
            <label htmlFor="station">Station</label>
            <select id="station" value={station} onChange={(e) => setStation(e.target.value)} style={{ font: "inherit", padding: "7px 9px", borderRadius: 4, border: "1px solid var(--line)", background: "var(--surface)", color: "var(--text)" }}>
              <option value="gw">Garden Well</option>
              <option value="pp">Paste Plant</option>
            </select>
          </div>
          <div style={{ display: "grid", gap: 4 }}>
            <label htmlFor="month">Month</label>
            <input id="month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          </div>
          <button onClick={run} disabled={busy} style={{ alignSelf: "end" }}>{busy ? "Importing… (up to a few minutes)" : "Run import"}</button>
          {r && <button className="ghost" onClick={download} style={{ alignSelf: "end" }}>Download results (JSON)</button>}
        </div>
      </section>

      {data?.error && <section className="card"><p style={{ margin: 0, color: "var(--red)" }}>{data.error}</p></section>}

      {r && r.warnings.length > 0 && (
        <section className="card">
          <h2>Warnings</h2>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{r.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </section>
      )}

      {f && (
        <section className="card">
          <h2>Station · {data?.station?.name}</h2>
          <div className="tw"><table>
            <thead><tr><th>Metric</th><th className="n">Calculated</th><th className="n">PDF</th><th>Difference</th></tr></thead>
            <tbody>
              <tr><td>Energy generated (kWh)</td><Diff calc={f.kwh} pdf={ex?.fleet.kwh} /></tr>
              <tr><td>Engine hours (h)</td><Diff calc={f.runHours} pdf={ex?.fleet.runHours} d={1} /></tr>
              <tr><td>Diesel consumed (L)</td><Diff calc={f.fuelL} pdf={ex?.fleet.fuelL} /></tr>
              <tr><td>Fleet efficiency (kWh/L)</td><Diff calc={f.kwhPerL} pdf={ex?.fleet.kwhPerL} d={2} /></tr>
              <tr><td>Fleet utilisation (%)</td><Diff calc={f.utilPct} pdf={ex?.fleet.utilPct} d={1} /></tr>
              <tr><td>Operating hours (h)</td><Diff calc={f.opHours} pdf={ex?.fleet.opHours} d={1} /></tr>
              <tr><td>Average site load (kW)</td><Diff calc={f.avgSiteKw} pdf={ex?.fleet.avgSiteKw} /></tr>
              <tr><td>Peak site load (kW)</td><Diff calc={f.peakSiteKw} pdf={ex?.fleet.peakSiteKw} /></tr>
              <tr><td>95th percentile (kW)</td><Diff calc={f.p95SiteKw} pdf={ex?.fleet.p95SiteKw} /></tr>
              <tr><td>Minimum site load (kW)</td><Diff calc={f.minSiteKw} pdf={undefined} /></tr>
              <tr><td>Scope 1 (t CO₂-e)</td><Diff calc={f.scope1T} pdf={undefined} d={1} /></tr>
              <tr><td>Scope 1 intensity (kg/MWh)</td><Diff calc={f.intensityKgPerMWh} pdf={undefined} /></tr>
            </tbody>
          </table></div>
        </section>
      )}

      {r && r.gens.length > 0 && (
        <section className="card">
          <h2>Generators</h2>
          {r.gens.map((g) => {
            const e = ex?.gens[g.id];
            return (
              <div key={g.id} style={{ display: "grid", gap: 8 }}>
                <strong>{g.id} ({g.asset}) · {g.unitName} · prime {fmt(g.primeKw)} kW · power data {g.powerCoveragePct.toFixed(1)}% of month</strong>
                <div className="tw"><table>
                  <thead><tr><th>Metric</th><th className="n">Calculated</th><th className="n">PDF</th><th>Difference</th></tr></thead>
                  <tbody>
                    <tr><td>Run hours</td><Diff calc={g.runHours} pdf={e?.runHours} d={1} /></tr>
                    <tr><td>Energy (kWh)</td><Diff calc={g.kwh} pdf={e?.kwh} /></tr>
                    <tr><td>Fuel (L)</td><Diff calc={g.fuelL} pdf={e?.fuelL} /></tr>
                    <tr><td>Avg kW running</td><Diff calc={g.avgKw} pdf={e?.avgKw} /></tr>
                    <tr><td>Max kW</td><Diff calc={g.maxKw} pdf={e?.maxKw} /></tr>
                    <tr><td>Min kW (10-min){g.minKw10At && <span className="muted"> · {new Date(g.minKw10At).toLocaleString("en-AU", { timeZone: "Australia/Perth", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} AWST</span>}</td><Diff calc={g.minKw10} pdf={e?.minKw} /></tr>
                    <tr><td>Efficiency (kWh/L)</td><Diff calc={g.kwhPerL} pdf={undefined} d={2} /></tr>
                    <tr><td>Avg % prime</td><Diff calc={g.avgPctPrime} pdf={undefined} d={1} /></tr>
                    <tr><td>Hours by band &lt;20 / 20–30 / 30–70 / 70–100 / &gt;100 %</td><td className="n" colSpan={3}>{g.bandHours.map((b) => fmt(b, 1)).join(" / ")} (telemetry {fmt(g.telemetryRunHours, 1)} h)</td></tr>
                    <tr><td>ComAp data received</td><td className="n muted" colSpan={3}>{g.fetch.requests} requests · points {Object.entries(g.fetch.points).map(([k, v]) => `${k} ${fmt(v)}`).join(" · ")} · largest reply {Object.entries(g.fetch.maxPage).map(([k, v]) => `${k} ${fmt(v)}`).join(" · ")}</td></tr>
                    <tr><td>Counters start → end</td><td className="n muted" colSpan={3}>kWh {fmt(g.counters.kwhStart)} → {fmt(g.counters.kwhEnd)} · fuel {fmt(g.counters.fuelStart, 1)} → {fmt(g.counters.fuelEnd, 1)} · hours {fmt(g.counters.hoursStart, 1)} → {fmt(g.counters.hoursEnd, 1)}</td></tr>
                  </tbody>
                </table></div>
              </div>
            );
          })}
          <p className="muted" style={{ margin: 0, fontSize: 12 }}>Green within 1% of the PDF, amber within 5%, red more than 5%.</p>
        </section>
      )}
    </>
  );
}
