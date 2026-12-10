import Link from "next/link";
import { currentUser } from "../../src/supabase/server";
import { loadMapData } from "../../src/map/points";
import { StationMap } from "../../src/map/StationMap";

export const dynamic = "force-dynamic";
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];

export default async function Portal() {
  const { sb, profile } = await currentUser();
  const [{ data: client }, { data: stations }, { data: reports }, map] = await Promise.all([
    profile?.client_id ? sb.from("clients").select("name").eq("id", profile.client_id).maybeSingle() : Promise.resolve({ data: null }),
    sb.from("stations").select("id, key, name, doc_prefix").order("name"),
    // Clients read published reports through client_reports (migration 0015); Silverstone reads the table.
    sb.from(profile?.role === "silverstone" ? "reports" : "client_reports").select("id, station_id, year, month, rev, published_at").eq("status", "published").order("year", { ascending: false }).order("month", { ascending: false }),
    loadMapData(sb),
  ]);
  return (
    <>
      <div><span className="eyebrow">{client?.name ?? (profile?.role === "silverstone" ? "Silverstone staff" : "")}</span><h1>Monthly reports</h1></div>
      {map.points.length > 0 && <section className="card"><h2>Your power stations</h2><StationMap points={map.points} showClient={profile?.role === "silverstone"} height={map.points.length > 1 ? 380 : 300} /></section>}
      {(stations ?? []).length === 0 && <section className="card"><p style={{ margin: 0 }}>No power stations are linked to your account yet. Contact Silverstone if you expected to see one.</p></section>}
      {(stations ?? []).map((s) => {
        const list = (reports ?? []).filter((r) => r.station_id === s.id);
        return (
          <section className="card" key={s.id}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2>{s.name} Power Station</h2>
              <Link href={`/station/${s.key}`}>Month to date →</Link>
            </div>
            {list.length === 0
              ? <span className="muted">No reports published yet.</span>
              : <ul style={{ margin: 0, paddingLeft: 18 }}>{list.map((r) => <li key={r.id}><Link href={`/report/${r.id}`}>{MONTHS[r.month - 1]} {r.year}</Link></li>)}</ul>}
          </section>
        );
      })}
    </>
  );
}
