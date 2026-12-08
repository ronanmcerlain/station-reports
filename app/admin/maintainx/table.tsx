"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveLink, sendHoursNow } from "./actions";

export interface MxRow { id: string; station: string; label: string; asset: string; sort: number; assetId: string; meterId: string; sync: boolean; comap: number | null; mx: number | null; mxDate: string | null }

const n = (v: number | null, d = 1) => (v == null ? "–" : v.toLocaleString("en-AU", { maximumFractionDigits: d }));

function check(r: { meterId: string; comap: number | null; mx: number | null }): { text: string; cls: string; ok: boolean } {
  if (!r.meterId) return { text: "No hours meter", cls: "info", ok: false };
  if (r.comap == null) return { text: "No ComAp hours", cls: "info", ok: false };
  if (r.mx == null) return { text: "No MaintainX reading yet", cls: "warn", ok: true };
  const d = r.comap - r.mx;
  if (d < -1) return { text: `MaintainX ${n(-d, 0)} h above ComAp`, cls: "fail", ok: false };
  if (d <= 24) return { text: "Matches", cls: "ok", ok: true };
  return { text: `MaintainX ${n(d, 0)} h behind`, cls: "warn", ok: true };
}

function Row({ r }: { r: MxRow }) {
  const router = useRouter();
  const [assetId, setAssetId] = useState(r.assetId), [meterId, setMeterId] = useState(r.meterId), [sync, setSync] = useState(r.sync);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const c = check({ meterId, comap: r.comap, mx: meterId === r.meterId ? r.mx : null });
  const dirty = assetId !== r.assetId || meterId !== r.meterId || sync !== r.sync;
  return (
    <tr>
      <td>{r.station}</td><td>{r.label}</td><td>{r.asset}</td>
      <td><input value={assetId} onChange={(e) => setAssetId(e.target.value)} aria-label="MaintainX asset ID" style={{ width: 100 }} inputMode="numeric" /></td>
      <td><input value={meterId} onChange={(e) => setMeterId(e.target.value)} aria-label="MaintainX hours meter ID" style={{ width: 90 }} inputMode="numeric" /></td>
      <td className="n">{n(r.mx)}{r.mxDate && <div className="muted" style={{ fontSize: 11 }}>{new Date(r.mxDate).toLocaleDateString("en-AU", { timeZone: "Australia/Perth", day: "numeric", month: "short", year: "2-digit" })}</div>}</td>
      <td className="n">{n(r.comap)}</td>
      <td><span className={`chip ${c.cls}`}>{c.text}</span></td>
      <td><input type="checkbox" checked={sync} disabled={!c.ok && !sync} onChange={(e) => setSync(e.target.checked)} aria-label={`Sync hours for ${r.station} ${r.label}`} /></td>
      <td>
        <span className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
          <button type="button" className={dirty ? "" : "ghost"} disabled={!dirty || pending} onClick={() => start(async () => { const x = await saveLink(r.id, assetId, meterId, sync); setMsg(x); if (x.ok) router.refresh(); })}>{pending ? "Saving…" : "Save"}</button>
          {msg.error && <span style={{ color: "var(--red)", fontSize: 12 }}>{msg.error}</span>}
        </span>
      </td>
    </tr>
  );
}

export function MaintainxTable({ rows }: { rows: MxRow[] }) {
  const [filter, setFilter] = useState("");
  const shown = rows.filter((r) => !filter || `${r.station} ${r.label} ${r.asset}`.toLowerCase().includes(filter.toLowerCase()));
  return (
    <>
      <div style={{ display: "grid", gap: 4, maxWidth: 280 }}><label htmlFor="mxf">Filter</label><input id="mxf" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Station or asset" /></div>
      <div className="tw"><table>
        <thead><tr><th>Station</th><th>Gen</th><th>Asset</th><th>MaintainX asset ID</th><th>Hours meter ID</th><th className="n">MaintainX hours</th><th className="n">ComAp hours</th><th>Check</th><th>Sync hours</th><th></th></tr></thead>
        <tbody>{shown.map((r) => <Row key={r.id} r={r} />)}</tbody>
      </table></div>
      <p className="muted" style={{ margin: 0, fontSize: 12 }}>IDs are the numbers in MaintainX web addresses (…/assets/<strong>12345</strong>). Sync can only be turned on where MaintainX is not above ComAp: fix those meters in MaintainX first.</p>
    </>
  );
}

export function SendNow() {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  return (
    <span className="row" style={{ gap: 8 }}>
      {confirm
        ? <><span>Send ComAp hours to MaintainX now for sets with sync on?</span><button type="button" disabled={pending} onClick={() => start(async () => { setConfirm(false); const r = await sendHoursNow(); setMsg(r); router.refresh(); })}>Yes, send</button><button type="button" className="ghost" onClick={() => setConfirm(false)}>Cancel</button></>
        : <button type="button" className="ghost" disabled={pending} onClick={() => setConfirm(true)}>{pending ? "Sending…" : "Send hours now"}</button>}
      {msg.ok && <span style={{ color: "var(--green)" }}>{msg.ok}</span>}
      {msg.error && <span style={{ color: "var(--red)" }}>{msg.error}</span>}
    </span>
  );
}
