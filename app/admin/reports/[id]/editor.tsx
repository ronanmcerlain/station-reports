"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ReportContent } from "../../../../src/report/content";
import { maintainxWorkOrders, saveContent, setActionsApproved, setPublished } from "../actions";

const n = (v: number | null | undefined, d = 0) => (v == null || !Number.isFinite(v) ? "–" : v.toLocaleString("en-AU", { minimumFractionDigits: d, maximumFractionDigits: d }));
const area = { font: "inherit", padding: 8, border: "1px solid var(--line)", borderRadius: 4, background: "var(--surface)", color: "var(--text)", width: "100%" } as const;

export function ReportEditor({ id, initial, status, actionsApproved, keyFigures }: {
  id: string; initial: ReportContent; status: string; actionsApproved: boolean;
  keyFigures: { kwh: number; hours: number; fuel: number; eff: number | null; peak: number | null; s1: number };
}) {
  const router = useRouter();
  const [c, setC] = useState<ReportContent>(initial);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [pending, start] = useTransition();
  const upd = (patch: Partial<ReportContent>) => { setC((x) => ({ ...x, ...patch })); setDirty(true); };
  const run = (fn: () => Promise<{ ok?: string; error?: string }>) => start(async () => { const r = await fn(); setMsg(r); if (r.ok) { setDirty(false); router.refresh(); } });
  const save = () => run(() => saveContent(id, c));

  const ta = (label: string, key: "intro" | "keyPoints" | "loadComm" | "fuelComm" | "emisComm" | "momComm", rows = 4, hint = "One point per line.") => (
    <div style={{ display: "grid", gap: 4 }}><label htmlFor={key}>{label}</label><textarea id={key} rows={rows} value={c[key]} onChange={(e) => upd({ [key]: e.target.value } as Partial<ReportContent>)} style={area} /><span className="muted" style={{ fontSize: 12 }}>{hint}</span></div>
  );

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="card" style={{ position: "sticky", top: 8, zIndex: 5 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="row">
            {status === "published" ? <span className="chip ok">Published</span> : <span className="chip warn">Draft (hidden from client)</span>}
            {actionsApproved ? <span className="chip ok">Actions &amp; recs approved</span> : <span className="chip info">Actions &amp; recs not approved</span>}
            <span className="muted" style={{ fontSize: 12 }}>{n(keyFigures.kwh)} kWh · {n(keyFigures.hours, 1)} h · {n(keyFigures.fuel)} L · {n(keyFigures.eff, 2)} kWh/L · peak {n(keyFigures.peak)} kW · {n(keyFigures.s1, 1)} t CO₂-e</span>
          </div>
          <div className="row">
            <button type="button" onClick={save} disabled={pending || !dirty}>{pending ? "Saving…" : dirty ? "Save changes" : "Saved"}</button>
            <button type="button" className="ghost" disabled={pending || dirty} onClick={() => run(() => setActionsApproved(id, !actionsApproved))}>{actionsApproved ? "Withdraw approval" : "Approve actions & recs"}</button>
            {status !== "published"
              ? (confirmPublish
                ? <><span>Publish to the client now?</span><button type="button" disabled={pending} onClick={() => { setConfirmPublish(false); run(() => setPublished(id, true)); }}>Yes, publish</button><button type="button" className="ghost" onClick={() => setConfirmPublish(false)}>Cancel</button></>
                : <button type="button" className="ghost" disabled={pending || dirty} onClick={() => setConfirmPublish(true)}>Publish now…</button>)
              : <button type="button" className="ghost" disabled={pending} onClick={() => run(() => setPublished(id, false))}>Unpublish</button>}
          </div>
        </div>
        {msg.ok && <span style={{ color: "var(--green)" }}>{msg.ok}</span>}
        {msg.error && <span style={{ color: "var(--red)" }}>{msg.error}</span>}
        {dirty && <span className="muted" style={{ fontSize: 12 }}>Unsaved changes. Save before approving or publishing.</span>}
      </section>

      <section className="card">
        <h2>Document control</h2>
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))" }}>
          {(["rev", "prepared", "reviewed", "approved"] as const).map((k) => (
            <div key={k} style={{ display: "grid", gap: 4 }}><label htmlFor={`doc-${k}`}>{{ rev: "Revision", prepared: "Prepared by", reviewed: "Reviewed by", approved: "Approved by" }[k]}</label>
              <input id={`doc-${k}`} value={c.doc[k]} onChange={(e) => upd({ doc: { ...c.doc, [k]: e.target.value } })} /></div>
          ))}
          <div style={{ display: "grid", gap: 4 }}><label htmlFor="doc-issue">Issue date</label><input id="doc-issue" type="date" value={c.doc.issueDate} onChange={(e) => upd({ doc: { ...c.doc, issueDate: e.target.value } })} /></div>
          <div style={{ display: "grid", gap: 4 }}><label htmlFor="avail">System availability (%)</label><input id="avail" type="number" min={0} max={100} step="0.1" value={c.availabilityPct} onChange={(e) => upd({ availabilityPct: Number(e.target.value) })} /></div>
        </div>
      </section>

      <section className="card">
        <h2>01 · Summary</h2>
        {ta("Station introduction", "intro", 3, "Carries over each month.")}
        {ta("Key points this month", "keyPoints", 7, "One point per line. Pre-filled from the figures; edit as needed.")}
      </section>

      <section className="card">
        <h2>Commentary</h2>
        {ta("02 · Generator loading", "loadComm")}
        {ta("03 · Fuel & efficiency", "fuelComm")}
        {ta("04 · Emissions", "emisComm", 3)}
        {ta("05 · Month on month", "momComm", 3)}
      </section>

      <section className="card">
        <h2>06 · Operations, maintenance &amp; HSE</h2>
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
          {([["inj", "Injuries"], ["lti", "Lost time injuries"], ["env", "Environmental incidents"], ["nm", "Near misses"], ["obs", "Safety observations"]] as const).map(([k, l]) => (
            <div key={k} style={{ display: "grid", gap: 4 }}><label htmlFor={`hse-${k}`}>{l}</label><input id={`hse-${k}`} type="number" min={0} value={c.hse[k]} onChange={(e) => upd({ hse: { ...c.hse, [k]: Math.max(0, Number(e.target.value) || 0) } })} /></div>
          ))}
        </div>
        <div className="tw"><table>
          <thead><tr><th>Item</th><th>Status</th><th>Detail</th></tr></thead>
          <tbody>{c.omhse.map((r, i) => (
            <tr key={i}>
              <td><input value={r.item} onChange={(e) => upd({ omhse: c.omhse.map((x, j) => (j === i ? { ...x, item: e.target.value } : x)) })} aria-label="Item" style={{ width: 200 }} /></td>
              <td><select value={r.status} onChange={(e) => upd({ omhse: c.omhse.map((x, j) => (j === i ? { ...x, status: e.target.value } : x)) })} aria-label="Status">
                {["", "Nil", "Complete", "In progress", "Issue"].map((s) => <option key={s} value={s}>{s || "–"}</option>)}</select></td>
              <td><textarea rows={2} value={r.detail} onChange={(e) => upd({ omhse: c.omhse.map((x, j) => (j === i ? { ...x, detail: e.target.value } : x)) })} aria-label="Detail" style={{ ...area, minWidth: 320 }} /></td>
            </tr>
          ))}</tbody>
        </table></div>
        <div className="row">
          <button type="button" className="ghost" onClick={() => upd({ omhse: [...c.omhse, { item: "", status: "", detail: "" }] })}>Add item</button>
          <button type="button" className="ghost" disabled={pending} onClick={() => start(async () => {
            const r = await maintainxWorkOrders(id);
            if (r.error) { setMsg({ error: r.error }); return; }
            if (!r.count) { setMsg({ ok: "No MaintainX work orders were completed for this station in the month." }); return; }
            upd({ omhse: c.omhse.map((row) =>
              /^scheduled maintenance/i.test(row.item) && r.scheduled ? { ...row, ...r.scheduled }
              : /^unplanned maintenance/i.test(row.item) && r.unplanned ? { ...row, ...r.unplanned } : row) });
            setMsg({ ok: `Inserted ${r.count} completed work order(s) from MaintainX. Check the wording, then save.` });
          })}>Insert MaintainX work orders</button>
        </div>
      </section>

      <section className="card">
        <h2>07 · Outstanding actions</h2>
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>Actions not marked Closed carry forward to next month&apos;s draft.</p>
        <div className="tw"><table>
          <thead><tr><th>#</th><th>Action</th><th>Responsible</th><th>Status</th><th>Due</th><th></th></tr></thead>
          <tbody>{c.actions.map((a, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td><textarea rows={2} value={a.action} onChange={(e) => upd({ actions: c.actions.map((x, j) => (j === i ? { ...x, action: e.target.value } : x)) })} aria-label="Action" style={{ ...area, minWidth: 300 }} /></td>
              <td><input value={a.resp} onChange={(e) => upd({ actions: c.actions.map((x, j) => (j === i ? { ...x, resp: e.target.value } : x)) })} aria-label="Responsible" /></td>
              <td><select value={a.status} onChange={(e) => upd({ actions: c.actions.map((x, j) => (j === i ? { ...x, status: e.target.value } : x)) })} aria-label="Status">
                {["Open", "In progress", "Ongoing", "Overdue", "Closed"].map((s) => <option key={s}>{s}</option>)}</select></td>
              <td><input value={a.due} onChange={(e) => upd({ actions: c.actions.map((x, j) => (j === i ? { ...x, due: e.target.value } : x)) })} aria-label="Due" style={{ width: 110 }} /></td>
              <td><button type="button" className="ghost" onClick={() => upd({ actions: c.actions.filter((_, j) => j !== i) })}>Remove</button></td>
            </tr>
          ))}</tbody>
        </table></div>
        <button type="button" className="ghost" onClick={() => upd({ actions: [...c.actions, { action: "", resp: "Silverstone Engineering", status: "Open", due: "" }] })}>Add action</button>

        <h2 style={{ marginTop: 8 }}>07 · Recommendations</h2>
        {c.recs.map((r, i) => (
          <div key={i} style={{ display: "grid", gap: 6, gridTemplateColumns: "minmax(160px, 1fr) 3fr auto", alignItems: "start" }}>
            <input value={r.title} placeholder="Heading" onChange={(e) => upd({ recs: c.recs.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} aria-label="Recommendation heading" />
            <textarea rows={2} value={r.text} onChange={(e) => upd({ recs: c.recs.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} aria-label="Recommendation detail" style={area} />
            <button type="button" className="ghost" onClick={() => upd({ recs: c.recs.filter((_, j) => j !== i) })}>Remove</button>
          </div>
        ))}
        <button type="button" className="ghost" onClick={() => upd({ recs: [...c.recs, { title: "", text: "" }] })}>Add recommendation</button>
      </section>
    </div>
  );
}
