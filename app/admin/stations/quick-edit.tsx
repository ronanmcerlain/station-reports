"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { renameClient, updateStationBasics } from "./actions";

export interface Row { id: string; key: string; name: string; client_id: string; doc_prefix: string; active: boolean; gens: number; latest: string | null }
type Client = { id: string; name: string };

function StationRow({ r, clients }: { r: Row; clients: Client[] }) {
  const [name, setName] = useState(r.name), [client, setClient] = useState(r.client_id), [doc, setDoc] = useState(r.doc_prefix);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const dirty = name !== r.name || client !== r.client_id || doc !== r.doc_prefix;
  return (
    <tr>
      <td><input value={name} onChange={(e) => setName(e.target.value)} aria-label="Station name" style={{ width: 190 }} /></td>
      <td><select value={client} onChange={(e) => setClient(e.target.value)} aria-label="Client">{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></td>
      <td><input value={doc} onChange={(e) => setDoc(e.target.value.toUpperCase())} aria-label="Site number" style={{ width: 90 }} /></td>
      <td className="n">{r.gens}</td>
      <td>{r.latest ?? <span className="muted">–</span>}</td>
      <td>{r.active ? <span className="chip ok">Active</span> : <span className="chip warn">Draft</span>}</td>
      <td>
        <div className="row" style={{ gap: 10, flexWrap: "nowrap" }}>
          <button type="button" className={dirty ? "" : "ghost"} disabled={!dirty || pending} onClick={() => start(async () => setMsg(await updateStationBasics(r.id, name, client, doc)))}>{pending ? "Saving…" : "Save"}</button>
          <Link href={`/admin/stations/${r.key}`}>Edit all</Link>
          {r.active && <Link href={`/station/${r.key}`}>Dashboard</Link>}
          {msg.ok && !dirty && <span style={{ color: "var(--green)" }}>✓</span>}
          {msg.error && <span style={{ color: "var(--red)" }}>{msg.error}</span>}
        </div>
      </td>
    </tr>
  );
}

export function StationsTable({ rows, clients }: { rows: Row[]; clients: Client[] }) {
  return (
    <div className="tw"><table>
      <thead><tr><th>Station name</th><th>Client</th><th>Site number</th><th className="n">Sets</th><th>Data to</th><th>Status</th><th></th></tr></thead>
      <tbody>{rows.map((r) => <StationRow key={r.id} r={r} clients={clients} />)}</tbody>
    </table></div>
  );
}

function ClientRow({ c }: { c: Client & { stations: number } }) {
  const [name, setName] = useState(c.name);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  return (
    <tr>
      <td><input value={name} onChange={(e) => setName(e.target.value)} aria-label="Client name" style={{ width: 260 }} /></td>
      <td className="n">{c.stations}</td>
      <td className="row" style={{ gap: 10 }}>
        <button type="button" className={name !== c.name ? "" : "ghost"} disabled={name === c.name || pending} onClick={() => start(async () => setMsg(await renameClient(c.id, name)))}>{pending ? "Saving…" : "Save"}</button>
        {msg.ok && name === c.name && <span style={{ color: "var(--green)" }}>✓</span>}
        {msg.error && <span style={{ color: "var(--red)" }}>{msg.error}</span>}
      </td>
    </tr>
  );
}

export function ClientsTable({ clients }: { clients: (Client & { stations: number })[] }) {
  return (
    <div className="tw"><table>
      <thead><tr><th>Client name (as shown on reports)</th><th className="n">Stations</th><th></th></tr></thead>
      <tbody>{clients.map((c) => <ClientRow key={c.id} c={c} />)}</tbody>
    </table></div>
  );
}
