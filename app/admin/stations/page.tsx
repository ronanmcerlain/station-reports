import Link from "next/link";
import { supabaseAdmin } from "../../../src/supabase/admin";
import { ClientsTable, StationsTable, type Row } from "./quick-edit";

export const dynamic = "force-dynamic";

export default async function Stations() {
  const admin = supabaseAdmin();
  const [{ data: stations }, { data: clients }, { data: latestDays }] = await Promise.all([
    admin.from("stations").select("id, key, name, client_id, doc_prefix, active, generators(active)").order("name"),
    admin.from("clients").select("id, name").order("name"),
    admin.from("station_days").select("station_id, day").order("day", { ascending: false }).limit(5000),
  ]);
  const latest = new Map<string, string>();
  for (const d of latestDays ?? []) if (!latest.has(d.station_id as string)) latest.set(d.station_id as string, d.day as string);
  const rows: Row[] = (stations ?? []).map((s) => ({
    id: s.id, key: s.key, name: s.name, client_id: s.client_id, doc_prefix: s.doc_prefix, active: s.active,
    gens: (s.generators as { active: boolean }[]).filter((g) => g.active).length, latest: latest.get(s.id) ?? null,
  }));
  const count = new Map<string, number>();
  for (const s of stations ?? []) count.set(s.client_id, (count.get(s.client_id) ?? 0) + 1);

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "end" }}>
        <div><span className="eyebrow">Silverstone admin</span><h1>Stations</h1></div>
        <Link href="/admin/stations/new"><button type="button">Add station</button></Link>
      </div>
      <section className="card">
        <p className="muted" style={{ margin: 0 }}>Edit a station&apos;s name, client or site number here and click Save. Use <strong>Edit all</strong> for generators, kVA, benchmark and to activate a draft. Clients always see month-to-date data for all their stations; <strong>Active</strong> turns on monthly reports.</p>
        <StationsTable rows={rows} clients={clients ?? []} />
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>Data is collected for drafts too, so history is ready when a station goes live.</p>
      </section>
      <section className="card">
        <h2>Clients</h2>
        <ClientsTable clients={(clients ?? []).map((c) => ({ ...c, stations: count.get(c.id) ?? 0 }))} />
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>Add a new client company on the Users page.</p>
      </section>
    </>
  );
}
