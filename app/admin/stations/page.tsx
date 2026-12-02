import Link from "next/link";
import { supabaseAdmin } from "../../../src/supabase/admin";

export const dynamic = "force-dynamic";

export default async function Stations() {
  const admin = supabaseAdmin();
  const [{ data: stations }, { data: days }] = await Promise.all([
    admin.from("stations").select("key, name, doc_prefix, active, clients(name), generators(active)").order("name"),
    admin.from("station_days").select("station_id, day, stations(key)").order("day", { ascending: false }).limit(2000),
  ]);
  const latest = new Map<string, string>();
  for (const d of days ?? []) { const k = (d.stations as unknown as { key: string } | null)?.key; if (k && !latest.has(k)) latest.set(k, d.day as string); }
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "end" }}>
        <div><span className="eyebrow">Silverstone admin</span><h1>Stations</h1></div>
        <Link href="/admin/stations/new"><button type="button">Add station</button></Link>
      </div>
      <section className="card">
        <div className="tw"><table>
          <thead><tr><th>Station</th><th>Client</th><th>EN</th><th className="n">Generators</th><th>Data to</th><th>Status</th><th></th></tr></thead>
          <tbody>{(stations ?? []).map((s) => (
            <tr key={s.key}>
              <td><strong>{s.name}</strong></td>
              <td>{(s.clients as unknown as { name: string } | null)?.name}</td>
              <td>{s.doc_prefix}</td>
              <td className="n">{(s.generators as { active: boolean }[]).filter((g) => g.active).length}</td>
              <td>{latest.get(s.key) ?? <span className="muted">–</span>}</td>
              <td>{s.active ? <span className="chip ok">Active</span> : <span className="chip warn">Draft</span>}</td>
              <td className="row" style={{ gap: 10 }}><Link href={`/admin/stations/${s.key}`}>Edit</Link>{s.active && <Link href={`/station/${s.key}`}>Dashboard</Link>}</td>
            </tr>
          ))}</tbody>
        </table></div>
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>A new or re-activated station back-fills this month and last month over the next few 15-minute updates.</p>
      </section>
    </>
  );
}
