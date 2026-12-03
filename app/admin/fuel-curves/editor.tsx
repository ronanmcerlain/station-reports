"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { assignCurve, deleteCurve, saveCurve, type CurvePoint } from "./actions";

export interface Curve { model: string; points: CurvePoint[]; source: string | null; updated_at: string }
export interface GenRow { id: string; station: string; label: string; asset: string; kva: number; model: string; curve: string | null; sort: number }

const blankPoints = (): CurvePoint[] => [25, 50, 75, 100].map((pct) => ({ pct, lph: null }));

function CurveCard({ curve, used, onDone }: { curve: Curve | null; used: number; onDone: () => void }) {
  const [name, setName] = useState(curve?.model ?? "");
  const [source, setSource] = useState(curve?.source ?? "");
  const [points, setPoints] = useState<CurvePoint[]>(curve?.points?.length ? curve.points : blankPoints());
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [confirmDel, setConfirmDel] = useState(false);
  const [pending, start] = useTransition();
  const setPt = (i: number, patch: Partial<CurvePoint>) => setPoints((p) => p.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const num = (v: string) => (v === "" ? null : Number(v));
  return (
    <section className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>{curve ? curve.model : "New fuel curve"}</h2>
        {curve && <span className="muted" style={{ fontSize: 12 }}>Used by {used} generator{used === 1 ? "" : "s"}</span>}
      </div>
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
        <div style={{ display: "grid", gap: 4 }}><label htmlFor={`n-${curve?.model ?? "new"}`}>Curve name</label><input id={`n-${curve?.model ?? "new"}`} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Himoinsa HRYW-1275 D5/6" /></div>
        <div style={{ display: "grid", gap: 4 }}><label htmlFor={`s-${curve?.model ?? "new"}`}>Source</label><input id={`s-${curve?.model ?? "new"}`} value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. SS-STD-SPEC-005 rev 1, PRP 50 Hz" /></div>
      </div>
      <div className="tw" style={{ maxWidth: 520 }}><table>
        <thead><tr><th className="n">Load (% of prime)</th><th className="n">Fuel (L/h)</th><th className="n">or kWh/L</th><th></th></tr></thead>
        <tbody>{points.map((p, i) => (
          <tr key={i}>
            <td className="n"><input type="number" min={1} max={120} value={p.pct ?? ""} onChange={(e) => setPt(i, { pct: Number(e.target.value) })} style={{ width: 80 }} aria-label="Load %" /></td>
            <td className="n"><input type="number" step="0.1" min={0} value={p.lph ?? ""} onChange={(e) => setPt(i, { lph: num(e.target.value), kwhPerL: null })} style={{ width: 90 }} aria-label="Litres per hour" /></td>
            <td className="n"><input type="number" step="0.01" min={0} value={p.kwhPerL ?? ""} onChange={(e) => setPt(i, { kwhPerL: num(e.target.value), lph: null })} style={{ width: 80 }} aria-label="kWh per litre" /></td>
            <td><button type="button" className="ghost" onClick={() => setPoints((x) => x.filter((_, j) => j !== i))}>Remove</button></td>
          </tr>
        ))}</tbody>
      </table></div>
      <div className="row">
        <button type="button" className="ghost" onClick={() => setPoints((x) => [...x, { pct: 0, lph: null }])}>Add point</button>
        <button type="button" disabled={pending} onClick={() => start(async () => { const r = await saveCurve(curve?.model ?? null, name, source, points); setMsg(r); if (r.ok) onDone(); })}>{pending ? "Saving…" : "Save curve"}</button>
        {curve && (confirmDel
          ? <><span>Delete this curve?</span><button type="button" onClick={() => start(async () => { setConfirmDel(false); const r = await deleteCurve(curve.model); setMsg(r); if (r.ok) onDone(); })}>Yes, delete</button><button type="button" className="ghost" onClick={() => setConfirmDel(false)}>Cancel</button></>
          : <button type="button" className="ghost" onClick={() => setConfirmDel(true)}>Delete…</button>)}
        {msg.ok && <span style={{ color: "var(--green)" }}>{msg.ok}</span>}
        {msg.error && <span style={{ color: "var(--red)" }}>{msg.error}</span>}
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 12 }}>Enter litres per hour from the spec sheet&apos;s fuel consumption table (preferred). Between points the value is interpolated; below the lowest point the trend of the first two points continues, so light-load running keeps an idle burn.</p>
    </section>
  );
}

function FuelSelect({ id, value, curves }: { id: string; value: string | null; curves: string[] }) {
  const router = useRouter();
  const [v, setV] = useState(value ?? "");
  const [state, setState] = useState<"" | "saving" | "saved" | "error">("");
  return (
    <span className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
      <select value={v} aria-label="Fuel" onChange={async (e) => {
        const next = e.target.value; setV(next); setState("saving");
        const r = await assignCurve([id], next || null);
        setState(r.ok ? "saved" : "error"); if (r.ok) router.refresh();
      }}>
        <option value="">ECU</option>
        {curves.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
      {state === "saving" && <span className="muted" style={{ fontSize: 12 }}>Saving…</span>}
      {state === "saved" && <span style={{ color: "var(--green)" }}>✓</span>}
      {state === "error" && <span style={{ color: "var(--red)", fontSize: 12 }}>Not saved</span>}
    </span>
  );
}

export function FuelCurvesEditor({ curves, gens }: { curves: Curve[]; gens: GenRow[] }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<string>(curves[0]?.model ?? "");
  const [filter, setFilter] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const shown = gens.filter((g) => !filter || `${g.station} ${g.label} ${g.asset} ${g.model} ${g.kva}`.toLowerCase().includes(filter.toLowerCase()));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const done = () => { setAdding(false); router.refresh(); };
  const apply = (curve: string | null) => start(async () => { const r = await assignCurve([...sel], curve); setMsg(r); if (r.ok) { setSel(new Set()); router.refresh(); } });

  return (
    <>
      {curves.map((c) => <CurveCard key={c.model} curve={c} used={gens.filter((g) => g.curve === c.model).length} onDone={done} />)}
      {adding ? <CurveCard curve={null} used={0} onDone={done} /> : <div><button type="button" onClick={() => setAdding(true)}>Add fuel curve</button></div>}

      <section className="card">
        <h2>Generators</h2>
        <div className="row">
          <div style={{ display: "grid", gap: 4 }}><label htmlFor="gfilter">Filter</label><input id="gfilter" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Station, model or kVA, e.g. 1278" /></div>
          <button type="button" className="ghost" style={{ alignSelf: "end" }} onClick={() => setSel(new Set(shown.map((g) => g.id)))}>Tick all shown</button>
          <button type="button" className="ghost" style={{ alignSelf: "end" }} onClick={() => setSel(new Set())}>Clear</button>
          <div style={{ display: "grid", gap: 4 }}><label htmlFor="gcurve">Curve</label>
            <select id="gcurve" value={target} onChange={(e) => setTarget(e.target.value)}>{curves.map((c) => <option key={c.model} value={c.model}>{c.model}</option>)}</select></div>
          <button type="button" disabled={pending || !sel.size || !target} style={{ alignSelf: "end" }} onClick={() => apply(target)}>Use curve for {sel.size || ""} ticked</button>
          <button type="button" className="ghost" disabled={pending || !sel.size} style={{ alignSelf: "end" }} onClick={() => apply(null)}>Set ticked to ECU</button>
        </div>
        {msg.ok && <span style={{ color: "var(--green)" }}>{msg.ok}</span>}
        {msg.error && <span style={{ color: "var(--red)" }}>{msg.error}</span>}
        <div className="tw"><table>
          <thead><tr><th></th><th>Station</th><th>Gen</th><th>Asset</th><th className="n">kVA</th><th>Make / model</th><th>Fuel</th></tr></thead>
          <tbody>{shown.map((g) => (
            <tr key={g.id}>
              <td><input type="checkbox" checked={sel.has(g.id)} onChange={() => toggle(g.id)} aria-label={`Select ${g.station} ${g.label}`} /></td>
              <td>{g.station}</td><td>{g.label}</td><td>{g.asset}</td><td className="n">{g.kva || "–"}</td><td>{g.model || "–"}</td>
              <td><FuelSelect id={g.id} value={g.curve} curves={curves.map((c) => c.model)} /></td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>
    </>
  );
}
