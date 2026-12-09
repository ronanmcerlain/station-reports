import type { ReportTelemetry } from "./build.ts";
import type { ReportContent } from "./content.ts";
import { loadStatus } from "./status.ts";
import { Bars, CompareBars, DailyChart, Legend, StackBars } from "./charts.tsx";

const n = (v: number | null | undefined, d = 0) => (v == null || !Number.isFinite(v) ? "–" : v.toLocaleString("en-AU", { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (a: number | null | undefined, b: number | null | undefined) => (a == null || b == null || !b ? "–" : `${a >= b ? "+" : "−"}${Math.abs(((a - b) / Math.abs(b)) * 100).toFixed(1)}%`);
const pts = (a: number | null | undefined, b: number | null | undefined) => (a == null || b == null ? "–" : Math.abs(a - b) < 0.05 ? "–" : `${a >= b ? "+" : "−"}${Math.abs(a - b).toFixed(1)} pts`);
const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);
const dmy = (d: string) => (d ? d.split("-").reverse().join("/") : "–");

function Kpi({ l, v, u }: { l: string; v: string; u: string }) {
  return <div className="kpi"><span className="l">{l}</span><span className="v">{v}</span><span className="u">{u}</span></div>;
}
function Sec({ num, title, children, id }: { num: string; title: string; children: React.ReactNode; id: string }) {
  return <section className="rsec" id={id}><div className="sech"><span className="num">{num}</span><h2>{title}</h2></div>{children}</section>;
}
function Bullets({ text, empty }: { text: string; empty?: string }) {
  const l = lines(text);
  return l.length ? <ul className="pts">{l.map((x, i) => <li key={i}>{x}</li>)}</ul> : empty ? <p className="muted">{empty}</p> : null;
}
function Comm({ text }: { text: string }) {
  return lines(text).length ? <div><p className="sub">Commentary</p><div className="comm"><Bullets text={text} /></div></div> : null;
}
const chipCls = (s: string) => (/^(nil|complete|closed)$/i.test(s) ? "ok" : /issue|overdue/i.test(s) ? "fail" : /open/i.test(s) ? "warn" : "info");

export function ReportView({ t, c, showActions }: { t: ReportTelemetry; c: ReportContent; showActions: boolean }) {
  const f = t.fleet, P = t.prior?.fleet, g = t.gens, S = t.station;
  const prime = g[0] ? g[0].kva * S.primeFactor : 0;
  const ids = g.map((x) => x.label);
  const bm = S.benchmarkKwhPerL;
  const status = (x: (typeof g)[number]) => loadStatus(x.runHours ? x.avgPctPrime : null, x.role);
  const fleetStatus = loadStatus(f.avgPctPrime);
  const installedKva = g.reduce((a, x) => a + x.kva, 0);
  const mom: [string, string, string, string][] = [
    ["System availability", `${n(c.availabilityPct)}%`, "", ""],
    ["Total energy generated", `${n(f.kwh)} kWh`, P ? `${n(P.kwh)} kWh` : "", pct(f.kwh, P?.kwh)],
    ["Total engine hours", `${n(f.runHours, 1)} h`, P ? `${n(P.runHours, 1)} h` : "", pct(f.runHours, P?.runHours)],
    ["Average site load", `${n(f.avgSiteKw)} kW`, P ? `${n(P.avgSiteKw)} kW` : "", pct(f.avgSiteKw, P?.avgSiteKw)],
    ["Peak site load", `${n(f.peakSiteKw)} kW`, P ? `${n(P.peakSiteKw)} kW` : "", pct(f.peakSiteKw, P?.peakSiteKw)],
    ["Fleet utilisation", `${n(f.utilPct, 1)}%`, P ? `${n(P.utilPct, 1)}%` : "", pts(f.utilPct, P?.utilPct)],
    ["Fleet efficiency", `${n(f.kwhPerL, 2)} kWh/L`, P ? `${n(P.kwhPerL, 2)} kWh/L` : "", pct(f.kwhPerL, P?.kwhPerL)],
    ["Total fuel consumed", `${n(f.fuelL)} L`, P ? `${n(P.fuelL)} L` : "", pct(f.fuelL, P?.fuelL)],
    ["Scope 1 emissions", `${n(f.scope1T, 1)} t CO₂-e`, P ? `${n(P.scope1T, 1)} t CO₂-e` : "", pct(f.scope1T, P?.scope1T)],
    ["Scope 1 intensity", `${n(f.intensityKgPerMWh)} kg/MWh`, P ? `${n(P.intensityKgPerMWh)} kg/MWh` : "", pct(f.intensityKgPerMWh, P?.intensityKgPerMWh)],
  ];

  return (
    <article className="report">
      <header className="rcover">
        <span className="eyebrow">MONTHLY POWER STATION REPORT</span>
        <h1>{S.name.toUpperCase()} POWER STATION<br />{t.period.label.toUpperCase()}</h1>
        <div className="meta">
          <div><span>Document no.</span>{t.docNo} · Rev {c.doc.rev}</div>
          <div><span>Client</span>{S.client}</div>
          <div><span>Site</span>{S.site ?? S.name}</div>
          <div><span>Reporting period</span>{t.period.range}</div>
          <div><span>Issue date</span>{dmy(c.doc.issueDate)}</div>
          <div><span>Prepared · reviewed · approved</span>{[c.doc.prepared, c.doc.reviewed, c.doc.approved].filter(Boolean).join(" · ") || "–"}</div>
        </div>
      </header>

      <Sec num="01" title="Performance summary" id="s1">
        {c.intro && <p className="intro">{c.intro}</p>}
        <p className="sub">Operations</p>
        <div className="kpis">
          <Kpi l="Energy generated" v={n(f.kwh)} u="kWh" /><Kpi l="Engine hours" v={n(f.runHours, 1)} u="h" /><Kpi l="Availability" v={`${n(c.availabilityPct)}%`} u="system" />
          <Kpi l="Fleet utilisation" v={`${n(f.utilPct, 1)}%`} u="of available hours" /><Kpi l="Diesel consumed" v={n(f.fuelL)} u={f.fuelEstimatedSets ? "L · includes Estimated Value" : "L"} /><Kpi l="Fleet efficiency" v={n(f.kwhPerL, 2)} u="kWh/L" />
        </div>
        <p className="sub">Emissions</p>
        <div className="kpis"><Kpi l="Scope 1" v={n(f.scope1T, 1)} u="t CO₂-e" /><Kpi l="Scope 1 + 3" v={n(f.scope1T + f.scope3T, 1)} u="t CO₂-e" /><Kpi l="Intensity" v={n(f.intensityKgPerMWh)} u="kg CO₂-e/MWh" /></div>
        <p className="sub">Key points this month</p>
        <Bullets text={c.keyPoints} />
        <div className="charts">
          <div className="chart"><h4>Energy generated by generator (kWh)</h4><Bars cats={ids} series={[{ name: "Energy", vals: g.map((x) => x.kwh), color: "var(--blue)" }]} /></div>
          <div className="chart"><h4>Run hours by generator (h)</h4><Bars cats={ids} dec={1} series={[{ name: "Run hours", vals: g.map((x) => x.runHours), color: "var(--grey)" }]} /></div>
        </div>
      </Sec>

      <Sec num="02" title="Generator loading" id="s2">
        <div className="kpis">
          <Kpi l="Average site load" v={n(f.avgSiteKw)} u="kW while operating" /><Kpi l="Peak site load" v={n(f.peakSiteKw)} u="kW" />
          <Kpi l="95th percentile" v={n(f.p95SiteKw)} u="kW" /><Kpi l="Fleet avg while running" v={n(f.avgKwRunning)} u={`kW (${n(f.avgPctPrime)}% PRP)`} />
        </div>
        <p className="sub">Generator details</p>
        <div className="tw"><table>
          <thead><tr><th>Gen</th><th>Asset ID</th><th>Make / model</th><th className="n">Rating (kVA)</th><th>Engine</th><th>Alternator</th><th>Role</th></tr></thead>
          <tbody>{g.map((x) => <tr key={x.label}><td>{x.label}</td><td>{x.asset}</td><td>{x.model ?? "–"}</td><td className="n">{n(x.kva)}</td><td>{x.engine ?? "–"}</td><td>{x.alternator ?? "–"}</td><td>{x.role}</td></tr>)}</tbody>
        </table></div>
        <p className="sub">Load profile</p>
        <div className="tw"><table>
          <thead><tr><th>Generator</th><th className="n">Run h</th><th className="n">Energy (kWh)</th><th className="n">Avg kW</th><th className="n">Max kW</th><th className="n">Min kW</th><th className="n">Utilisation</th><th className="n">Avg % PRP</th><th>Load status</th></tr></thead>
          <tbody>
            {g.map((x) => { const s = status(x); return <tr key={x.label}><td>{x.label} ({x.asset})</td><td className="n">{n(x.runHours, 1)}</td><td className="n">{n(x.kwh)}</td><td className="n">{n(x.avgKw)}</td><td className="n">{n(x.maxKw)}</td><td className="n">{n(x.minKw10)}</td><td className="n">{n(x.utilPct, 1)}%</td><td className="n">{n(x.avgPctPrime, 1)}%</td><td><span className={`chip ${s.cls}`}>{s.text}</span></td></tr>; })}
            <tr className="tot"><td>Fleet</td><td className="n">{n(f.runHours, 1)}</td><td className="n">{n(f.kwh)}</td><td className="n">{n(f.avgKwRunning)}</td><td className="n">–</td><td className="n">–</td><td className="n">{n(f.utilPct, 1)}%</td><td className="n">{n(f.avgPctPrime, 1)}%</td><td><span className={`chip ${fleetStatus.cls}`}>{fleetStatus.text}</span></td></tr>
          </tbody>
        </table></div>
        <p className="note">Avg kW = energy ÷ run hours. Avg % PRP = Avg kW ÷ prime kW (kVA × {S.primeFactor}{prime ? ` = ${n(prime)} kW` : ""}). Min kW is the lowest 10-minute average while running steadily. Utilisation is against {n(t.period.calHours)} hours.</p>
        <p className="sub">Time at load (run hours in each band, % of prime kW)</p>
        <div className="tw"><table>
          <thead><tr><th>Generator</th><th className="n">Run h</th><th className="n">&lt; 20%</th><th className="n">20–30%</th><th className="n">30–70%</th><th className="n">70–100%</th><th className="n">&gt; 100%</th><th>Status</th></tr></thead>
          <tbody>
            {g.map((x) => { const s = status(x); return <tr key={x.label}><td>{x.label} ({x.asset})</td><td className="n">{n(x.runHours, 1)}</td>{x.bandHours.map((b, i) => <td key={i} className="n">{n(b, 1)}</td>)}<td><span className={`chip ${s.cls}`}>{s.text}</span></td></tr>; })}
            <tr className="tot"><td>Fleet</td><td className="n">{n(f.runHours, 1)}</td>{f.bandHours.map((b, i) => <td key={i} className="n">{n(b, 1)}</td>)}<td><span className={`chip ${fleetStatus.cls}`}>{fleetStatus.text}</span></td></tr>
          </tbody>
        </table></div>
        <p className="note">Key: below 20% severely underloaded (red) · 20–30% underloaded (amber) · 30–70% normal · average above 70% high (amber, ISO 8528-1) · above 100% overloaded (red). Band totals are from 1-minute telemetry, so they differ slightly from the engine-hour counters.</p>
        <div className="charts">
          <div className="chart"><h4>Average and maximum load per generator (kW)</h4>
            <Bars cats={ids} series={[{ name: "Average kW", vals: g.map((x) => x.avgKw), color: "var(--blue)" }, { name: "Max kW", vals: g.map((x) => x.maxKw), color: "var(--blue50)" }]} refs={prime ? [{ v: prime * 0.3, color: "var(--amber)" }, { v: prime * 0.7, color: "var(--red)" }] : []} />
            <Legend items={[["Average kW", "var(--blue)"], ["Max kW", "var(--blue50)"], ["30% PRP (dashed)", "var(--amber)"], ["70% PRP (dashed)", "var(--red)"]]} /></div>
          <div className="chart"><h4>Run hours by load band</h4>
            <StackBars cats={ids} series={["< 20%", "20–30%", "30–70%", "70–100%", "> 100%"].map((name, i) => ({ name, vals: g.map((x) => x.bandHours[i]), color: ["var(--red)", "var(--amber)", "var(--blue)", "var(--blue50)", "var(--grey)"][i] }))} />
            <Legend items={[["< 20%", "var(--red)"], ["20–30%", "var(--amber)"], ["30–70%", "var(--blue)"], ["70–100%", "var(--blue50)"], ["> 100%", "var(--grey)"]]} /></div>
        </div>
        <Comm text={c.loadComm} />
      </Sec>

      <Sec num="03" title="Fuel & efficiency" id="s3">
        <div className="kpis">
          <Kpi l="Diesel consumed" v={n(f.fuelL)} u={f.fuelEstimatedSets ? "L · includes Estimated Value" : "L"} /><Kpi l="Fleet efficiency" v={n(f.kwhPerL, 2)} u="kWh/L" /><Kpi l="Specific consumption" v={n(f.kwhPerL ? 1 / f.kwhPerL : null, 3)} u="L/kWh" />
          {bm ? <Kpi l={`Of ${S.benchmarkPointPct}% PRP benchmark`} v={`${n(f.kwhPerL ? (f.kwhPerL / bm) * 100 : null, 1)}%`} u={`${n(bm, 2)} kWh/L`} /> : null}
        </div>
        <div className="tw"><table>
          <thead><tr><th>Generator</th><th className="n">Fuel (L)</th><th className="n">Energy (kWh)</th><th className="n">Efficiency (kWh/L)</th><th className="n">L/kWh</th><th className="n">Benchmark (kWh/L)</th></tr></thead>
          <tbody>
            {g.map((x) => <tr key={x.label}><td>{x.label} ({x.asset})</td><td className="n">{n(x.fuelL)}{x.fuelEstimated ? <span className="chip info" style={{ marginLeft: 6 }}>Estimated Value</span> : null}</td><td className="n">{n(x.kwh)}</td><td className="n">{n(x.kwhPerL, 2)}{x.fuelEstimated ? <span className="chip info" style={{ marginLeft: 6 }}>Estimated Value</span> : null}</td><td className="n">{n(x.kwhPerL ? 1 / x.kwhPerL : null, 3)}</td><td className="n">{n(bm, 2)}</td></tr>)}
            <tr className="tot"><td>Fleet</td><td className="n">{n(f.fuelL)}</td><td className="n">{n(f.kwh)}</td><td className="n">{n(f.kwhPerL, 2)}</td><td className="n">{n(f.kwhPerL ? 1 / f.kwhPerL : null, 3)}</td><td className="n">{n(bm, 2)}</td></tr>
          </tbody>
        </table></div>
        {f.fuelEstimatedSets ? <p className="note">Estimated Value: no fuel metering on {g.filter((x) => x.fuelEstimated).map((x) => x.label).join(", ")}. Fuel is estimated from each minute&apos;s load using the manufacturer&apos;s fuel consumption at 25/50/75/100% PRP (SS-STD-SPEC-005), so efficiency and emissions for these sets are also estimated values.</p> : null}
        {f.fuelMissingSets?.length ? <p className="note">No fuel figure was available for {f.fuelMissingSets.join(", ")}; fleet efficiency and emissions intensity cover the other sets only, and fuel and emissions totals exclude {f.fuelMissingSets.length > 1 ? "these sets" : "this set"}.</p> : null}
        {bm ? <p className="note">Benchmark: manufacturer efficiency at {S.benchmarkPointPct}% PRP{S.benchmarkSpec ? ` (${S.benchmarkSpec})` : ""}.</p> : null}
        <div className="charts"><div className="chart"><h4>Fuel efficiency by generator (kWh/L)</h4>
          <Bars cats={[...ids, "Fleet"]} dec={2} max={Math.max(5, (bm ?? 0) * 1.2)} series={[{ name: "kWh/L", vals: [...g.map((x) => x.kwhPerL), f.kwhPerL], color: "var(--blue)" }]} refs={bm ? [{ v: bm, color: "var(--grey)" }] : []} />
          {bm ? <Legend items={[["Efficiency", "var(--blue)"], [`${S.benchmarkPointPct}% PRP benchmark (dashed)`, "var(--grey)"]]} /> : null}</div></div>
        <Comm text={c.fuelComm} />
      </Sec>

      <Sec num="04" title="Emissions" id="s4">
        <div className="kpis">
          <Kpi l="Scope 1" v={n(f.scope1T, 1)} u={f.fuelEstimatedSets ? "t CO₂-e · includes Estimated Value" : "t CO₂-e"} /><Kpi l="Scope 3" v={n(f.scope3T, 1)} u="t CO₂-e" /><Kpi l="Scope 1 + 3" v={n(f.scope1T + f.scope3T, 1)} u="t CO₂-e" />
          <Kpi l="Intensity (Scope 1)" v={n(f.intensityKgPerMWh)} u="kg CO₂-e/MWh" /><Kpi l="Intensity (Scope 1 + 3)" v={n(f.kwh ? ((f.scope1T + f.scope3T) * 1e6) / f.kwh : null)} u="kg CO₂-e/MWh" />
          <Kpi l="Change on prior month" v={P ? pct(f.intensityKgPerMWh, P.intensityKgPerMWh) : "–"} u={P ? "Scope 1 intensity" : "First report"} />
        </div>
        <div className="tw"><table>
          <thead><tr><th>Generator</th><th className="n">Fuel (L)</th><th className="n">Energy (kWh)</th><th className="n">Scope 1 (t)</th><th className="n">Scope 3 (t)</th><th className="n">Total (t)</th><th className="n">Intensity (kg/MWh)</th></tr></thead>
          <tbody>
            {g.map((x) => { const s1 = (x.fuelL ?? 0) * 0.00271, s3 = (x.fuelL ?? 0) * 0.000668; return <tr key={x.label}><td>{x.label} ({x.asset})</td><td className="n">{n(x.fuelL)}</td><td className="n">{n(x.kwh)}</td><td className="n">{n(s1, 1)}</td><td className="n">{n(s3, 1)}</td><td className="n">{n(s1 + s3, 1)}</td><td className="n">{n(x.kwh ? (s1 * 1e6) / x.kwh : null)}</td></tr>; })}
            <tr className="tot"><td>Fleet</td><td className="n">{n(f.fuelL)}</td><td className="n">{n(f.kwh)}</td><td className="n">{n(f.scope1T, 1)}</td><td className="n">{n(f.scope3T, 1)}</td><td className="n">{n(f.scope1T + f.scope3T, 1)}</td><td className="n">{n(f.intensityKgPerMWh)}</td></tr>
          </tbody>
        </table></div>
        <p className="note">Scope 1 (t) = fuel (L) × 0.00271; Scope 3 (t) = fuel (L) × 0.000668. Method: National Greenhouse Accounts Factors 2026, diesel oil, stationary energy (38.6 GJ/kL; Scope 1 70.2 kg CO₂-e/GJ; Scope 3 17.3 kg CO₂-e/GJ).</p>
        <Comm text={c.emisComm} />
      </Sec>

      <Sec num="05" title="Month on month" id="s5">
        <div className="tw"><table>
          <thead><tr><th>Metric</th><th className="n">{t.period.label}</th><th className="n">{t.prior?.label ?? "Prior month"}</th><th className="n">Change</th></tr></thead>
          <tbody>{mom.map(([m, a, b, ch]) => <tr key={m}><td>{m}</td><td className="n">{a}</td><td className="n">{P ? b || "–" : "First report"}</td><td className="n">{P ? ch || "–" : "–"}</td></tr>)}</tbody>
        </table></div>
        {P && <div className="chart"><h4>{t.period.label} compared with {t.prior!.label}</h4>
          <CompareBars prevLabel={t.prior!.label} curLabel={t.period.label} items={[
            { name: "Energy (MWh)", prev: P.kwh / 1000, cur: f.kwh / 1000 }, { name: "Engine hours", prev: P.runHours, cur: f.runHours },
            { name: "Avg site load (kW)", prev: P.avgSiteKw ?? 0, cur: f.avgSiteKw ?? 0 }, { name: "Peak site load (kW)", prev: P.peakSiteKw ?? 0, cur: f.peakSiteKw ?? 0 },
            { name: "Fuel (kL)", prev: P.fuelL / 1000, cur: f.fuelL / 1000 }, { name: "Efficiency (kWh/L)", prev: P.kwhPerL ?? 0, cur: f.kwhPerL ?? 0, dec: 2 },
            { name: "Scope 1 (t)", prev: P.scope1T, cur: f.scope1T }, { name: "Intensity (kg/MWh)", prev: P.intensityKgPerMWh ?? 0, cur: f.intensityKgPerMWh ?? 0 },
          ]} />
          <Legend items={[[t.prior!.label, "var(--grey)"], [t.period.label, "var(--blue)"]]} /></div>}
        <div className="chart"><h4>Daily operation · {t.period.label}</h4>
          <DailyChart daily={f.daily} days={new Date(Date.UTC(t.period.year, t.period.month, 0)).getUTCDate()} startDay={t.period.partFrom ? Number(t.period.partFrom.slice(8)) : 1} />
          <Legend items={[["Operating hours", "var(--blue50)"], ["Average load (kW)", "var(--blue)"], ["Peak load (kW)", "var(--red)"]]} /></div>
        <Comm text={c.momComm} />
      </Sec>

      <Sec num="06" title="Operations, maintenance & HSE" id="s6">
        <p className="sub">HSE statistics</p>
        <div className="kpis">
          <Kpi l="Injuries" v={n(c.hse.inj)} u="this month" /><Kpi l="Lost time injuries" v={n(c.hse.lti)} u="this month" /><Kpi l="Environmental incidents" v={n(c.hse.env)} u="this month" />
          <Kpi l="Near misses" v={n(c.hse.nm)} u="this month" /><Kpi l="Safety observations" v={n(c.hse.obs)} u="this month" />
        </div>
        <div className="tw"><table>
          <thead><tr><th>Item</th><th>Status</th><th>Detail</th></tr></thead>
          <tbody>{c.omhse.map((r, i) => <tr key={i}><td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{r.item}</td><td>{r.status ? <span className={`chip ${chipCls(r.status)}`}>{r.status}</span> : "–"}</td><td>{r.detail || "–"}</td></tr>)}</tbody>
        </table></div>
      </Sec>

      <Sec num="07" title="Actions & recommendations" id="s7">
        {!showActions ? (
          <div className="banner">Silverstone&apos;s actions and recommendations for this month have not been added yet. This section will be updated.</div>
        ) : (
          <>
            <p className="sub">Outstanding actions</p>
            {c.actions.length ? <div className="tw"><table>
              <thead><tr><th className="n">#</th><th>Action</th><th>Responsible</th><th>Status</th><th>Due</th></tr></thead>
              <tbody>{c.actions.map((a, i) => <tr key={i}><td className="n">{i + 1}</td><td>{a.action}</td><td>{a.resp}</td><td>{a.status ? <span className={`chip ${chipCls(a.status)}`}>{a.status}</span> : "–"}</td><td style={{ whiteSpace: "nowrap" }}>{a.due}</td></tr>)}</tbody>
            </table></div> : <p className="muted">No outstanding actions.</p>}
            <p className="sub">Recommendations</p>
            {c.recs.length ? <ol className="pts">{c.recs.map((r, i) => <li key={i}><strong>{r.title}</strong> {r.text}</li>)}</ol> : <p className="muted">No recommendations this month.</p>}
          </>
        )}
      </Sec>

      <footer className="rfoot"><span>{t.docNo} · Rev {c.doc.rev}</span><span>Silverstone Energy Pty Ltd · ABN 87 665 696 766 · Commercial in confidence. Prepared for {S.client}.</span></footer>
      <p className="note" style={{ padding: "0 24px 16px" }}>Installed {n(installedKva)} kVA. Data from ComAp WebSupervisor{t.period.daysMissing.length ? `; telemetry incomplete for ${t.period.daysMissing.length} day(s)` : ""}.</p>
    </article>
  );
}
