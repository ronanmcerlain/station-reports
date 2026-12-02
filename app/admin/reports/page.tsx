import Link from "next/link";
import { supabaseAdmin } from "../../../src/supabase/admin";
import { MONTHS } from "../../../src/report/build";
import { perthDate } from "../../../src/report/days";
import { GenerateButton } from "./generate-button";

export const dynamic = "force-dynamic";

export default async function Reports({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const sp = await searchParams;
  const today = perthDate(Date.now());
  // Default: last month (the one being reported on).
  const d = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1));
  const ym = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  const year = Number(ym.slice(0, 4)), month = Number(ym.slice(5, 7));
  const admin = supabaseAdmin();
  const [{ data: stations }, { data: reports }, { data: days }] = await Promise.all([
    admin.from("stations").select("id, key, name, active, clients(name)").eq("active", true).order("name"),
    admin.from("reports").select("id, station_id, status, actions_approved, imported_at, published_at").eq("year", year).eq("month", month),
    admin.from("station_days").select("station_id, complete").gte("day", `${ym}-01`).lte("day", `${ym}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`),
  ]);
  const nDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const done = new Map<string, number>();
  for (const x of days ?? []) if (x.complete) done.set(x.station_id, (done.get(x.station_id) ?? 0) + 1);
  const byStation = new Map((reports ?? []).map((r) => [r.station_id, r]));
  const months = Array.from({ length: 6 }, (_, i) => { const m = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2 - i, 1)); return `${m.getUTCFullYear()}-${String(m.getUTCMonth() + 1).padStart(2, "0")}`; });

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "end" }}>
        <div><span className="eyebrow">Silverstone admin</span><h1>Monthly reports</h1></div>
        <div className="row">{months.map((m) => (
          <Link key={m} href={`/admin/reports?month=${m}`} className={`chip ${m === ym ? "ok" : "info"}`} style={{ textDecoration: "none", fontSize: 13, padding: "5px 10px" }}>
            {MONTHS[Number(m.slice(5)) - 1].slice(0, 3)} {m.slice(0, 4)}
          </Link>
        ))}</div>
      </div>
      <section className="card">
        <h2>{MONTHS[month - 1]} {year}</h2>
        <div className="tw"><table>
          <thead><tr><th>Station</th><th>Client</th><th>Data</th><th>Report</th><th>Actions &amp; recs</th><th></th></tr></thead>
          <tbody>{(stations ?? []).map((s) => {
            const r = byStation.get(s.id), have = done.get(s.id) ?? 0;
            return (
              <tr key={s.id}>
                <td><strong>{s.name}</strong></td>
                <td>{(s.clients as unknown as { name: string } | null)?.name}</td>
                <td>{have >= nDays ? <span className="chip ok">Complete</span> : <span className="chip warn">{have}/{nDays} days</span>}</td>
                <td>{!r ? <span className="muted">Not started</span> : r.status === "published" ? <span className="chip ok">Published</span> : <span className="chip warn">Draft</span>}</td>
                <td>{!r ? "–" : r.actions_approved ? <span className="chip ok">Approved</span> : <span className="chip info">Not approved</span>}</td>
                <td><div className="row" style={{ gap: 10, flexWrap: "nowrap" }}>
                  {r && <Link href={`/admin/reports/${r.id}`}>Review</Link>}
                  {r && <Link href={`/report/${r.id}`}>View</Link>}
                  <GenerateButton stationId={s.id} year={year} month={month} label={r ? "Refresh figures" : "Create draft"} />
                </div></td>
              </tr>
            );
          })}</tbody>
        </table></div>
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>Refreshing figures recalculates from the stored data and keeps everything Silverstone has written. Drafts are hidden from clients until published.</p>
      </section>
    </>
  );
}
