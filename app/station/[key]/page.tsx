import Link from "next/link";
import { notFound } from "next/navigation";
import { currentUser } from "../../../src/supabase/server";
import { addDays, perthDate, perthDayStart } from "../../../src/report/days";
import { periodFromDays, type StationDay, type PeriodResult } from "../../../src/report/period";
import { monthStarts } from "../../../src/report/refresh";
import { loadStatus } from "../../../src/report/status";
import { loadCurves } from "../../../src/report/curves";
import { LiveStatus, RefreshButton } from "./live";

export const dynamic = "force-dynamic";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const n = (v: number | null | undefined, d = 0) => (v == null || !Number.isFinite(v) ? "–" : v.toLocaleString("en-AU", { minimumFractionDigits: d, maximumFractionDigits: d }));

function consecutive(rows: StationDay[], from: string, count: number): StationDay[] {
  const map = new Map(rows.map((r) => [r.day, r]));
  return Array.from({ length: count }, (_, i) => {
    const day = addDays(from, i);
    return map.get(day) ?? { day, gens: {}, complete: false, as_of: "" };
  });
}

function Change({ now, prev, invert = false, pts = false }: { now: number | null | undefined; prev: number | null | undefined; invert?: boolean; pts?: boolean }) {
  if (now == null || prev == null || !Number.isFinite(now) || !Number.isFinite(prev) || prev === 0) return <span className="muted">–</span>;
  const c = pts ? now - prev : ((now - prev) / Math.abs(prev)) * 100;
  if (Math.abs(c) < 0.05) return <span className="muted">no change</span>;
  const good = invert ? c < 0 : c > 0;
  return <span style={{ color: good ? "var(--green)" : "var(--muted)" }}>{c > 0 ? "▲" : "▼"} {Math.abs(c).toFixed(1)}{pts ? " pts" : "%"}</span>;
}

function Kpi({ label, value, unit, now, prev, invert, pts }: { label: string; value: string; unit: string; now?: number | null; prev?: number | null; invert?: boolean; pts?: boolean }) {
  return (
    <div className="kpi">
      <span className="l">{label}</span>
      <span className="v">{value}</span>
      <span className="u">{unit}</span>
      {prev !== undefined && <span className="u">vs last month: <Change now={now} prev={prev} invert={invert} pts={pts} /></span>}
    </div>
  );
}

function DailyChart({ daily, days }: { daily: PeriodResult["fleet"]["daily"]; days: number }) {
  const W = 860, H = 230, L = 44, R = 50, T = 14, B = 30, pw = W - L - R, ph = H - T - B;
  const gw = pw / days;
  const maxKw = Math.max(10, ...daily.map((d) => d.peakKw ?? 0));
  const top = Math.ceil(maxKw / Math.pow(10, Math.floor(Math.log10(maxKw)))) * Math.pow(10, Math.floor(Math.log10(maxKw)));
  const yh = (h: number) => T + ph - (h / 24) * ph, yk = (k: number) => T + ph - (k / top) * ph;
  const pts = daily.filter((d) => d.avgKw != null).map((d) => `${L + gw * (d.day - 1) + gw / 2},${yk(d.avgKw!)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Daily operating hours and load" style={{ width: "100%", height: "auto", display: "block" }}>
      {[0, 6, 12, 18, 24].map((h) => <g key={h}><line x1={L} x2={W - R} y1={yh(h)} y2={yh(h)} stroke="var(--line)" /><text x={L - 6} y={yh(h) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{h}</text></g>)}
      {[0, 0.5, 1].map((f) => <text key={f} x={W - R + 6} y={yk(top * f) + 4} fontSize="11" fill="var(--muted)">{n(top * f)}</text>)}
      {daily.map((d) => (
        <g key={d.day}>
          {d.hours > 0 && <rect x={L + gw * (d.day - 1) + gw * 0.18} y={yh(d.hours)} width={gw * 0.64} height={yh(0) - yh(d.hours)} fill="var(--blue50)"><title>{`Day ${d.day}: ${d.hours} h`}</title></rect>}
          {d.peakKw != null && <rect x={L + gw * (d.day - 1) + gw / 2 - 3.5} y={yk(d.peakKw) - 3.5} width="7" height="7" fill="var(--red)"><title>{`Day ${d.day} peak ${n(d.peakKw)} kW`}</title></rect>}
          <text x={L + gw * (d.day - 1) + gw / 2} y={H - 12} textAnchor="middle" fontSize="11" fill="var(--muted)">{d.day}</text>
        </g>
      ))}
      {pts && <polyline points={pts} fill="none" stroke="var(--blue)" strokeWidth="2" />}
      {daily.filter((d) => d.avgKw != null).map((d) => <circle key={d.day} cx={L + gw * (d.day - 1) + gw / 2} cy={yk(d.avgKw!)} r="3" fill="var(--blue)"><title>{`Day ${d.day} average ${n(d.avgKw)} kW`}</title></circle>)}
      <text x={L - 34} y={T - 2} fontSize="11" fill="var(--muted)">Hours</text>
      <text x={W - R + 6} y={T - 2} fontSize="11" fill="var(--muted)">kW</text>
    </svg>
  );
}

export default async function StationDashboard({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { sb, profile } = await currentUser();
  const { data: st } = await sb.from("stations")
    .select("id, key, name, doc_prefix, prime_factor, benchmark_point_pct, benchmark_kwh_per_l, clients(name), generators(label, asset, model, kva, role, fuel_source, fuel_curve, sort, active)")
    .eq("key", key).maybeSingle();
  if (!st) notFound();
  const gens = (st.generators as { label: string; asset: string; model: string | null; kva: number; role: string; fuel_source: string; fuel_curve: string | null; sort: number; active: boolean }[])
    .filter((g) => g.active).sort((a, b) => a.sort - b.sort);
  const curves = await loadCurves(sb, gens.filter((g) => g.fuel_source === "estimate").map((g) => g.fuel_curve ?? g.model));
  const pgens = gens.map((g) => ({ label: g.label, primeKw: g.kva * Number(st.prime_factor), fuelFactor: 1, fuelCurve: g.fuel_source === "estimate" ? curves.get(g.fuel_curve ?? g.model ?? "") ?? null : null }));
  const isSS = profile?.role === "silverstone";

  const today = perthDate(Date.now());
  const { firstThis, firstPrev } = monthStarts(today);
  const { data: rows } = await sb.from("station_days").select("day, gens, complete, as_of").eq("station_id", st.id).gte("day", firstPrev).order("day");
  const all = (rows ?? []) as StationDay[];
  const thisRows = all.filter((r) => r.day >= firstThis);
  const asOf = Math.max(0, ...thisRows.map((r) => Date.parse(r.as_of)));
  const monthStart = perthDayStart(firstThis);
  const elapsedMin = asOf > monthStart ? Math.floor((asOf - monthStart) / 3_600_000) * 60 : 0;
  const [y, m] = firstThis.split("-").map(Number);
  const clientName = (st.clients as unknown as { name: string } | null)?.name;

  // Data normally arrives every 15 minutes; say so plainly when it hasn't for over an hour.
  const staleMs = asOf > 0 ? Date.now() - asOf : 0;
  const stale = staleMs > 3_600_000 && (
    <section role="status" className="card" style={{ borderColor: "var(--amber)", background: "var(--amber-bg)" }}>
      <p style={{ margin: 0 }}><strong>Figures are not up to date.</strong> The latest data is from {new Date(asOf).toLocaleString("en-AU", { timeZone: "Australia/Perth", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} AWST, {staleMs < 48 * 3_600_000 ? `${Math.round(staleMs / 3_600_000)} hours` : `${Math.round(staleMs / 86_400_000)} days`} ago. Updates resume automatically once the site and ComAp are back in contact.</p>
    </section>
  );

  const header = (
    <div className="row" style={{ justifyContent: "space-between", alignItems: "end" }}>
      <div>
        <span className="eyebrow">{clientName} · {st.doc_prefix}</span>
        <h1>{st.name} Power Station</h1>
        <p className="muted" style={{ margin: "4px 0 0" }}>
          <strong>Month to date, {MONTHS[m - 1]} {y}</strong>
          {elapsedMin > 0 && <> · 1 {MONTHS[m - 1].slice(0, 3)} to {new Date(monthStart + elapsedMin * 60_000).toLocaleString("en-AU", { timeZone: "Australia/Perth", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} AWST</>}
          {" · "}Not yet reviewed by Silverstone
        </p>
      </div>
      <div className="row">
        <Link href="/portal" className="muted">All reports</Link>
        {isSS && <RefreshButton stationKey={st.key} />}
      </div>
    </div>
  );

  if (elapsedMin === 0) {
    return (<>{header}{stale}<LiveStatus stationKey={st.key} /><section className="card"><p style={{ margin: 0 }}>No data stored for this month yet. Figures appear within 15 minutes of the first update{isSS ? ", or click Refresh now" : ""}.</p></section></>);
  }

  const dayCount = Math.ceil(elapsedMin / 1440);
  const mtd = periodFromDays(consecutive(thisRows, firstThis, dayCount), pgens, elapsedMin, monthStart);
  const prevRows = all.filter((r) => r.day < firstThis);
  const prevDaysInMonth = Math.round((monthStart - perthDayStart(firstPrev)) / 86_400_000);
  const prevMin = Math.min(elapsedMin, prevDaysInMonth * 1440);
  const prevSet = consecutive(prevRows, firstPrev, Math.ceil(prevMin / 1440));
  const prev = prevSet.every((d) => Object.keys(d.gens).length) ? periodFromDays(prevSet, pgens, prevMin, perthDayStart(firstPrev)) : null;
  const f = mtd.fleet, pf = prev?.fleet;
  const benchPct = f.kwhPerL && st.benchmark_kwh_per_l ? (f.kwhPerL / Number(st.benchmark_kwh_per_l)) * 100 : null;

  return (
    <>
      {header}
      {stale}
      <LiveStatus stationKey={st.key} />

      <section className="card">
        <h2>Operations</h2>
        <div className="kpis">
          <Kpi label="Energy generated" value={n(f.kwh)} unit="kWh" now={f.kwh} prev={pf?.kwh ?? null} />
          <Kpi label="Engine hours" value={n(f.runHours, 1)} unit="h" now={f.runHours} prev={pf?.runHours ?? null} />
          <Kpi label="Diesel consumed" value={n(f.fuelL)} unit={f.fuelEstimatedSets ? `L · Estimated Value (${f.fuelEstimatedSets} set${f.fuelEstimatedSets > 1 ? "s" : ""} without fuel metering)` : "L"} now={f.fuelL} prev={pf?.fuelL ?? null} invert />
          <Kpi label="Fleet efficiency" value={n(f.kwhPerL, 2)} unit={benchPct ? `kWh/L · ${n(benchPct, 0)}% of ${st.benchmark_point_pct}% PRP benchmark` : "kWh/L"} now={f.kwhPerL} prev={pf?.kwhPerL ?? null} />
          <Kpi label="Fleet utilisation" value={`${n(f.utilPct, 1)}%`} unit="of available hours" now={f.utilPct} prev={pf?.utilPct ?? null} pts />
          <Kpi label="Average site load" value={n(f.avgSiteKw)} unit="kW while operating" now={f.avgSiteKw} prev={pf?.avgSiteKw ?? null} />
          <Kpi label="Peak site load" value={n(f.peakSiteKw)} unit="kW" now={f.peakSiteKw} prev={pf?.peakSiteKw ?? null} />
          <Kpi label="Scope 1 emissions" value={n(f.scope1T, 1)} unit="t CO₂-e" now={f.scope1T} prev={pf?.scope1T ?? null} invert />
          <Kpi label="Emissions intensity" value={n(f.intensityKgPerMWh)} unit="kg CO₂-e/MWh" now={f.intensityKgPerMWh} prev={pf?.intensityKgPerMWh ?? null} invert />
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>
          {prev ? `Compared with the same period of last month (first ${n(prevMin / 60, 0)} hours).` : "No comparison yet: last month's data is still being loaded."}
        </p>
      </section>

      <section className="card">
        <h2>Generators</h2>
        <div className="tw"><table>
          <thead><tr><th>Generator</th><th className="n">Run h</th><th className="n">Energy (kWh)</th><th className="n">Fuel (L)</th><th className="n">kWh/L</th><th className="n">Avg kW</th><th className="n">Max kW</th><th className="n">Avg % PRP</th><th className="n">Utilisation</th><th>Load status</th></tr></thead>
          <tbody>
            {mtd.gens.map((g, i) => {
              const s = !(Number(gens[i].kva) > 0) ? { text: "Rating not set", cls: "info" } : loadStatus(g.runHours ? g.avgPctPrime : null, gens[i].role);
              return (
                <tr key={g.id}>
                  <td>{g.id} ({gens[i].asset})</td>
                  <td className="n">{n(g.runHours, 1)}</td><td className="n">{n(g.kwh)}</td><td className="n">{n(g.fuelL)}{g.fuelEstimated ? <span className="chip info" style={{ marginLeft: 6 }}>Estimated Value</span> : null}</td><td className="n">{n(g.kwhPerL, 2)}{g.fuelEstimated ? <span className="chip info" style={{ marginLeft: 6 }}>Estimated Value</span> : null}</td>
                  <td className="n">{n(g.avgKw)}</td><td className="n">{n(g.maxKw)}</td><td className="n">{g.avgPctPrime == null ? "–" : `${n(g.avgPctPrime, 1)}%`}</td><td className="n">{g.utilPct == null ? "–" : `${n(g.utilPct, 1)}%`}</td>
                  <td><span className={`chip ${s.cls}`}>{s.text}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
        <div className="tw"><table>
          <thead><tr><th>Run hours by load band (% of prime)</th><th className="n">&lt; 20%</th><th className="n">20–30%</th><th className="n">30–70%</th><th className="n">70–100%</th><th className="n">&gt; 100%</th></tr></thead>
          <tbody>
            {mtd.gens.map((g) => <tr key={g.id}><td>{g.id}</td>{g.bandHours.map((b, i) => <td key={i} className="n">{n(b, 1)}</td>)}</tr>)}
            <tr><td><strong>Fleet</strong></td>{f.bandHours.map((b, i) => <td key={i} className="n"><strong>{n(b, 1)}</strong></td>)}</tr>
          </tbody>
        </table></div>
      </section>

      <section className="card">
        <h2>Daily operation</h2>
        <DailyChart daily={f.daily} days={new Date(Date.UTC(y, m, 0)).getUTCDate()} />
        <div className="row muted" style={{ fontSize: 12 }}>
          <span><i style={{ display: "inline-block", width: 10, height: 10, background: "var(--blue50)", marginRight: 5 }} />Operating hours</span>
          <span><i style={{ display: "inline-block", width: 10, height: 10, background: "var(--blue)", borderRadius: 5, marginRight: 5 }} />Average load (kW)</span>
          <span><i style={{ display: "inline-block", width: 10, height: 10, background: "var(--red)", marginRight: 5 }} />Peak load (kW)</span>
        </div>
      </section>
      <p className="muted" style={{ fontSize: 12, margin: 0 }}>Updated every 15 minutes from ComAp WebSupervisor. Figures may change slightly when Silverstone reviews the month.</p>
    </>
  );
}
