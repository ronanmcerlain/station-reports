"use client";
import React, { Fragment, useState, useTransition } from "react";
import { workOrderDetail } from "./actions";
import { STATUS_LABEL, TYPE_LABEL, mxWorkOrderUrl, type WoDetail, type WoListItem } from "../../../src/maintainx/detail";

const tz = "Australia/Perth";
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-AU", { timeZone: tz, day: "numeric", month: "short" }) : "–");
const when = (s: string | null) => (s ? new Date(s).toLocaleString("en-AU", { timeZone: tz, dateStyle: "medium", timeStyle: "short" }) : "–");
const statusCls: Record<string, string> = { DONE: "ok", IN_PROGRESS: "info", ON_HOLD: "warn", OPEN: "warn" };

function Detail({ d }: { d: WoDetail }) {
  const m = d.summary;
  const line = (label: string, value: React.ReactNode) => <div><span className="muted">{label}: </span>{value}</div>;
  return (
    <div style={{ display: "grid", gap: 6, padding: "6px 4px 10px", fontSize: 13, maxWidth: "95ch" }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "start" }}>
        <div style={{ display: "grid", gap: 2 }}>
          <span><strong>{d.asset ?? "–"}</strong>{d.location && <span className="muted"> · {d.location}</span>}</span>
          <span className="muted">{d.completedAt ? <>Completed {when(d.completedAt)}{d.completedBy && ` by ${d.completedBy}`}</> : <>Created {when(d.createdAt)}{d.assignees.length > 0 && ` · assigned to ${d.assignees.join(", ")}`}</>}</span>
        </div>
        <a href={d.url} target="_blank" rel="noopener noreferrer"><button type="button" className="ghost">Open in MaintainX ↗</button></a>
      </div>
      {d.description && line("Work", <span style={{ whiteSpace: "pre-wrap" }}>{d.description}</span>)}
      {d.procedure && line("Procedure", m.checks
        ? <>{d.procedure} · {m.checks} check{m.checks === 1 ? "" : "s"}, {m.failed.length ? <strong style={{ color: "var(--red)" }}>{m.failed.length} failed: {m.failed.join("; ")}</strong> : "all passed"}</>
        : d.procedure)}
      {m.readings.length > 0 && line("Readings", m.readings.map((r) => `${r.label} ${r.value}`).join(" · "))}
      {m.notes.map((n, i) => <div key={i}>{line(n.label, <span style={{ whiteSpace: "pre-wrap" }}>{n.text}</span>)}</div>)}
      {d.parts.length > 0 && line("Parts", d.parts.map((p) => `${p.name}${p.qty != null ? ` × ${p.qty}` : ""}`).join(" · "))}
      {d.comments.length > 0 && line("Comments", d.comments.map((c) => c.text).join(" · "))}
      {m.meterWarnings.map((w, i) => <div key={i} style={{ color: "var(--amber)" }}>⚠ {w.label} → {w.meter}. {w.warning} Fix the field in the procedure template.</div>)}
    </div>
  );
}

export function WorkOrders({ items, error }: { items: WoListItem[]; error: string | null }) {
  const stations = [...new Set(items.map((w) => w.station).filter(Boolean))].sort();
  const [station, setStation] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [cache, setCache] = useState<Record<number, { detail?: WoDetail; error?: string }>>({});
  const [pending, start] = useTransition();

  const shown = items.filter((w) => (!station || w.station === station)
    && (!status || (status === "open" ? w.status !== "DONE" : w.status === "DONE"))
    && (!q || `${w.title} ${w.gen} ${w.number ?? ""}`.toLowerCase().includes(q.toLowerCase())));

  function toggle(id: number) {
    if (open === id) { setOpen(null); return; }
    setOpen(id);
    start(async () => { const r = await workOrderDetail(id); setCache((c) => ({ ...c, [id]: r })); });
  }

  return (
    <>
      {error && <p style={{ margin: 0, color: "var(--red)" }}>{error}</p>}
      <div className="row">
        <div style={{ display: "grid", gap: 4 }}><label htmlFor="wos">Station</label>
          <select id="wos" value={station} onChange={(e) => setStation(e.target.value)}><option value="">All stations</option>{stations.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div style={{ display: "grid", gap: 4 }}><label htmlFor="wost">Status</label>
          <select id="wost" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Open and done</option><option value="open">Open / in progress / on hold</option><option value="done">Done</option></select></div>
        <div style={{ display: "grid", gap: 4 }}><label htmlFor="woq">Search</label><input id="woq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title, generator or WO #" /></div>
        <span className="muted" style={{ fontSize: 12, alignSelf: "end" }}>{shown.length} of {items.length}</span>
      </div>
      <div className="tw"><table>
        <thead><tr><th>WO #</th><th>Date</th><th>Station</th><th>Generator</th><th>Title</th><th>Type</th><th>Status</th></tr></thead>
        <tbody>
          {shown.length === 0 && <tr><td colSpan={7} className="muted">No work orders.</td></tr>}
          {shown.map((w) => (
            <Fragment key={w.id}>
              <tr onClick={() => toggle(w.id)} style={{ cursor: "pointer", background: open === w.id ? "var(--band)" : undefined }}
                tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(w.id); } }} aria-expanded={open === w.id}>
                <td><a href={mxWorkOrderUrl(w.id)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>{w.number ?? w.id}</a></td>
                <td style={{ whiteSpace: "nowrap" }}>{day(w.completedAt ?? w.createdAt)}</td>
                <td>{w.station}</td><td>{w.gen}</td>
                <td><span style={{ color: "var(--head-ink)", textDecoration: "underline", textDecorationColor: "var(--line)" }}>{w.title}</span></td>
                <td>{w.type ? TYPE_LABEL[w.type] ?? w.type : "–"}</td>
                <td><span className={`chip ${statusCls[w.status] ?? "info"}`}>{STATUS_LABEL[w.status] ?? w.status}</span></td>
              </tr>
              {open === w.id && (
                <tr><td colSpan={7} style={{ background: "var(--band)" }}>
                  {!cache[w.id] || (pending && !cache[w.id]?.detail) ? <span className="muted">Loading from MaintainX…</span>
                    : cache[w.id].error ? <span style={{ color: "var(--red)" }}>{cache[w.id].error}</span>
                    : <Detail d={cache[w.id].detail!} />}
                </td></tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table></div>
      <p className="muted" style={{ margin: 0, fontSize: 12 }}>Work orders on linked generators: everything updated in the last 30 days, plus anything still open. Click a row for a brief description of the works; the WO number opens it in MaintainX.</p>
    </>
  );
}
