"use client";
import { Fragment, useState, useTransition } from "react";
import { workOrderDetail } from "./actions";
import { STATUS_LABEL, TYPE_LABEL, mxWorkOrderUrl, type WoDetail, type WoListItem } from "../../../src/maintainx/detail";

const tz = "Australia/Perth";
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-AU", { timeZone: tz, day: "numeric", month: "short" }) : "–");
const when = (s: string | null) => (s ? new Date(s).toLocaleString("en-AU", { timeZone: tz, dateStyle: "medium", timeStyle: "short" }) : "–");
const statusCls: Record<string, string> = { DONE: "ok", IN_PROGRESS: "info", ON_HOLD: "warn", OPEN: "warn" };

function Detail({ d }: { d: WoDetail }) {
  const warn = d.sections.flatMap((s) => s.answers).filter((a) => a.meterWarning);
  return (
    <div style={{ display: "grid", gap: 14, padding: "6px 4px 10px" }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "start" }}>
        <div style={{ display: "grid", gap: 2, fontSize: 13 }}>
          <span><strong>{d.asset ?? "–"}</strong>{d.location && <span className="muted"> · {d.location}</span>}</span>
          <span className="muted">Created {when(d.createdAt)}{d.completedAt && <> · Completed {when(d.completedAt)}{d.completedBy && ` by ${d.completedBy}`}</>}{d.dueDate && <> · Due {when(d.dueDate)}</>}</span>
          {d.assignees.length > 0 && <span className="muted">Assigned to {d.assignees.join(", ")}</span>}
          {d.categories.length > 0 && <span className="muted">{d.categories.join(" · ")}</span>}
        </div>
        <a href={d.url} target="_blank" rel="noopener noreferrer"><button type="button" className="ghost">Open in MaintainX ↗</button></a>
      </div>
      {d.description && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{d.description}</p>}
      {warn.map((a, i) => <p key={i} style={{ margin: 0, color: "var(--amber)", fontSize: 13 }}>⚠ <strong>{a.label}</strong> → {a.meter}. {a.meterWarning} Fix the field in the procedure template.</p>)}
      {d.photos.length > 0 && <Photos list={d.photos} />}

      {d.procedure && <h3 style={{ margin: 0, fontSize: 14 }}>{d.procedure}</h3>}
      {d.sections.length === 0 && d.procedure && <span className="muted" style={{ fontSize: 13 }}>No answers recorded yet.</span>}
      {d.sections.map((s, i) => (
        <div key={i} style={{ display: "grid", gap: 4 }}>
          {s.heading && <div style={{ fontWeight: 700, fontSize: 13 }}>{s.heading}</div>}
          <div className="tw"><table>
            <tbody>{s.answers.map((a, j) => (
              <tr key={j}>
                <td style={{ width: "45%" }}>{a.label}{a.meter && <div className="muted" style={{ fontSize: 11 }}>Meter: {a.meter}</div>}</td>
                <td>
                  {a.answer && <span className={/^(pass|yes)$/i.test(a.answer) ? "chip ok" : /^(fail|no)$/i.test(a.answer) ? "chip fail" : ""} style={{ whiteSpace: "pre-wrap" }}>{a.answer}</span>}
                  {a.photos.length > 0 && <Photos list={a.photos} small />}
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        </div>
      ))}

      {d.parts.length > 0 && (
        <div style={{ display: "grid", gap: 4 }}>
          <div style={{ fontWeight: 700, fontSize: 13 }}>Parts used</div>
          <div className="tw"><table><tbody>{d.parts.map((p, i) => <tr key={i}><td>{p.name}</td><td className="n" style={{ width: 80 }}>{p.qty ?? "–"}</td></tr>)}</tbody></table></div>
        </div>
      )}
      {d.comments.length > 0 && (
        <div style={{ display: "grid", gap: 4 }}>
          <div style={{ fontWeight: 700, fontSize: 13 }}>Comments</div>
          {d.comments.map((c, i) => <div key={i} style={{ fontSize: 13 }}><span className="muted">{when(c.at)}{c.by && ` · ${c.by}`}</span><div style={{ whiteSpace: "pre-wrap" }}>{c.text}</div></div>)}
        </div>
      )}
      <span className="muted" style={{ fontSize: 11 }}>Photo links from MaintainX expire after about an hour; close and reopen the work order to refresh them.</span>
    </div>
  );
}

function Photos({ list, small }: { list: WoDetail["photos"]; small?: boolean }) {
  const h = small ? 64 : 110;
  return (
    <div className="row" style={{ gap: 6, marginTop: small ? 4 : 0 }}>
      {list.map((p, i) => (
        <a key={i} href={p.url} target="_blank" rel="noopener noreferrer" title={p.name}>
          {p.isImage
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={p.url} alt={p.name} loading="lazy" style={{ height: h, width: "auto", maxWidth: h * 1.5, objectFit: "cover", borderRadius: 4, border: "1px solid var(--line)" }} />
            : <span className="chip info">{p.name}</span>}
        </a>
      ))}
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
    // Refetch each time it's opened so photo links are fresh.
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
      <p className="muted" style={{ margin: 0, fontSize: 12 }}>Work orders on linked generators: everything updated in the last 30 days, plus anything still open. Click a row for the service report; the WO number opens it in MaintainX.</p>
    </>
  );
}
