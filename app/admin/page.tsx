import Link from "next/link";
import { supabaseAdmin } from "../../src/supabase/admin";
import { loadMapData } from "../../src/map/points";
import { StationMap } from "../../src/map/StationMap";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const admin = supabaseAdmin();
  const [{ data: stations }, map] = await Promise.all([
    admin.from("stations").select("key, name, active, clients(name)").order("name"),
    loadMapData(admin),
  ]);
  const items = [
    { href: "/admin/reports", title: "Monthly reports", text: "Create drafts, review and edit, approve Actions & Recommendations, and publish to clients." },
    { href: "/admin/import", title: "Monthly import check", text: "Pull a month from ComAp and compare the figures with an issued report." },
    { href: "/admin/stations", title: "Stations", text: "Add and edit stations, clients, EN numbers and the ComAp units for each generator." },
    { href: "/admin/fuel-curves", title: "Fuel curves", text: "Fuel curves from spec sheets, and which generators estimate fuel from load instead of ECU fuel used." },
    { href: "/admin/maintainx", title: "MaintainX", text: "Link generators to MaintainX assets and hour meters; work orders feed the monthly report; daily engine-hours sync." },
    { href: "/admin/users", title: "Users", text: "Invite Silverstone staff and client users, and remove access." },
    { href: "/admin/comap", title: "ComAp connection test", text: "Check the WebSupervisor connection and list each controller's signals." },
  ];
  return (
    <>
      <div><span className="eyebrow">Silverstone admin</span><h1>Power station reporting</h1></div>
      <section className="card">
        <h2>Station map</h2>
        <StationMap points={map.points} />
        {map.unplaced.length > 0 && <p className="muted" style={{ margin: 0, fontSize: 13 }}>No location yet: {map.unplaced.map((u, i) => <span key={u.key}>{i ? ", " : ""}<Link href={`/admin/stations/${u.key}`}>{u.name}</Link></span>)}. Add GPS coordinates on the station page.</p>}
      </section>
      <section className="card">
        <h2>Stations · month to date</h2>
        <div className="row">{(stations ?? []).map((s) => <Link key={s.key} href={`/station/${s.key}`} className="chip info" style={{ fontSize: 13, padding: "6px 12px", textDecoration: "none" }}>{s.name} · {(s.clients as unknown as { name: string } | null)?.name}{s.active ? "" : " (draft)"}</Link>)}</div>
      </section>
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
        {items.map((i) => (
          <Link key={i.href} href={i.href} className="card" style={{ textDecoration: "none", color: "inherit" }}>
            <h2>{i.title}</h2><span className="muted">{i.text}</span>
          </Link>
        ))}
      </div>
    </>
  );
}
