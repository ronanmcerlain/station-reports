"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ratingsFromComap, saveStation, type GenForm, type StationForm } from "../actions";

const ROLES = ["Duty", "Standby", "Duty / standby", "Standby / duty"];
const blankGen = (n: number): GenForm => ({ label: `G${n}`, asset: "", comap_unit_name: "", kva: 0, role: "Duty", fuel_source: "meter", fuel_curve: "", model: "", engine: "", alternator: "", active: true });

/** Guess label and asset from a ComAp unit name, e.g. "Tambrah G2 - GE147" → G2 / GE147. */
function guess(name: string, n: number) {
  const label = /\bG(?:EN)?[_ ]?0?(\d+)\b/i.exec(name)?.[1];
  const asset = /\b(GE|RP|SB|FT)[- ]?\d{2,4}\b/i.exec(name)?.[0]?.replace(/[- ]/, "").toUpperCase() ?? /GEN_\d+/i.exec(name)?.[0] ?? "";
  return { label: label ? `G${Number(label)}` : `G${n}`, asset };
}

export function StationEditor({ initial, clients, units, usedBy, curves }: { initial: StationForm; clients: { id: string; name: string }[]; units: string[]; usedBy: Record<string, string>; curves: string[] }) {
  const router = useRouter();
  const [f, setF] = useState<StationForm>(initial);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [match, setMatch] = useState("");
  const [pending, start] = useTransition();
  const set = <K extends keyof StationForm>(k: K, v: StationForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const setGen = (i: number, patch: Partial<GenForm>) => setF((x) => ({ ...x, generators: x.generators.map((g, j) => (j === i ? { ...g, ...patch } : g)) }));
  const taken = new Set(f.generators.map((g) => g.comap_unit_name));
  const matches = match.trim().length >= 2 ? units.filter((u) => u.toLowerCase().includes(match.trim().toLowerCase()) && !taken.has(u) && !usedBy[u]) : [];

  function addMatches() {
    setF((x) => {
      const add = matches.map((u, i) => { const gs = guess(u, x.generators.length + i + 1); return { ...blankGen(x.generators.length + i + 1), ...gs, comap_unit_name: u, kva: x.generators[0]?.kva ?? 0, model: x.generators[0]?.model ?? "" }; });
      return { ...x, generators: [...x.generators, ...add].sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true })) };
    });
    setMatch("");
  }

  function save() {
    setMsg({});
    start(async () => {
      const r = await saveStation(f);
      setMsg(r);
      if (r.ok && r.key && r.key !== initial.key) router.replace(`/admin/stations/${r.key}`);
      else if (r.ok) router.refresh();
    });
  }

  const field = (label: string, el: React.ReactNode, hint?: string) => (
    <div style={{ display: "grid", gap: 4, minWidth: 0 }}><label>{label}</label>{el}{hint && <span className="muted" style={{ fontSize: 12 }}>{hint}</span>}</div>
  );

  return (
    <>
      <section className="card">
        <h2>Station</h2>
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
          {field("Name", <input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Tambrah" />, "Shown as “<name> Power Station”.")}
          {field("Short code", <input value={f.key} onChange={(e) => set("key", e.target.value.toLowerCase())} placeholder="e.g. tambrah" />, "Used in the web address. Lower case, no spaces.")}
          {field("Client", <select value={f.client_id} onChange={(e) => set("client_id", e.target.value)}><option value="" disabled>Choose…</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>, "Add new companies on the Users page.")}
          {field("Site", <input value={f.site} onChange={(e) => set("site", e.target.value)} />)}
          {field("EN job number", <input value={f.doc_prefix} onChange={(e) => set("doc_prefix", e.target.value.toUpperCase())} placeholder="EN1234" />)}
          {field("Commissioned (first report date)", <input type="date" value={f.commissioned_on} onChange={(e) => set("commissioned_on", e.target.value)} />, "Leave blank if it ran all of last month.")}
          {field("Benchmark point (% PRP)", <input type="number" min={10} max={100} value={f.benchmark_point_pct} onChange={(e) => set("benchmark_point_pct", Number(e.target.value))} />)}
          {field("Benchmark efficiency (kWh/L)", <input type="number" step="0.01" value={f.benchmark_kwh_per_l ?? ""} onChange={(e) => set("benchmark_kwh_per_l", e.target.value ? Number(e.target.value) : null)} />)}
          {field("Benchmark source", <input value={f.benchmark_spec} onChange={(e) => set("benchmark_spec", e.target.value)} placeholder="SS-STD-SPEC-005" />)}
        </div>
        {field("Introduction (report section 01)", <textarea rows={3} value={f.intro} onChange={(e) => set("intro", e.target.value)} style={{ font: "inherit", padding: 8, border: "1px solid var(--line)", borderRadius: 4, background: "var(--surface)", color: "var(--text)" }} />)}
        <label className="row" style={{ fontSize: 14, color: "var(--text)" }}><input type="checkbox" checked={f.active} onChange={(e) => set("active", e.target.checked)} /> Active: collect data, show the dashboard and produce monthly reports</label>
      </section>

      <section className="card">
        <h2>Generators</h2>
        <div className="row">
          {field("Add ComAp units whose name contains", <input value={match} onChange={(e) => setMatch(e.target.value)} placeholder="e.g. Tambrah" />)}
          <button type="button" className="ghost" disabled={!matches.length} onClick={addMatches} style={{ alignSelf: "end" }}>Add {matches.length || ""} unit{matches.length === 1 ? "" : "s"}</button>
          <button type="button" className="ghost" onClick={() => setF((x) => ({ ...x, generators: [...x.generators, blankGen(x.generators.length + 1)] }))} style={{ alignSelf: "end" }}>Add one manually</button>
          <button type="button" className="ghost" disabled={pending || !f.generators.length} style={{ alignSelf: "end" }} onClick={() => start(async () => {
            setMsg({});
            const r = await ratingsFromComap(f.generators.map((g) => g.comap_unit_name));
            if (r.error) { setMsg({ error: r.error }); return; }
            const n = Object.keys(r.kva ?? {}).length;
            setF((x) => ({ ...x, generators: x.generators.map((g) => (r.kva?.[g.comap_unit_name] ? { ...g, kva: r.kva[g.comap_unit_name] } : g)) }));
            setMsg(n ? { ok: `Filled kVA for ${n} of ${f.generators.length} sets from each controller's Nominal Power (kW ÷ 0.8). Check against the nameplate prime rating, then save.` } : { error: "No ratings came back from ComAp (units offline?). Enter kVA by hand." });
          })}>Fill kVA from ComAp</button>
        </div>
        {matches.length > 0 && <span className="muted" style={{ fontSize: 12 }}>Will add: {matches.join(" · ")}</span>}
        <div className="tw"><table>
          <thead><tr><th>Label</th><th>Asset ID</th><th>ComAp unit</th><th className="n">Prime kVA</th><th>Role</th><th>Fuel</th><th>Make / model</th><th>Active</th><th></th></tr></thead>
          <tbody>
            {f.generators.length === 0 && <tr><td colSpan={9} className="muted">No generators yet. Search for the station&apos;s ComAp units above.</td></tr>}
            {f.generators.map((g, i) => (
              <tr key={i}>
                <td><input value={g.label} onChange={(e) => setGen(i, { label: e.target.value })} style={{ width: 60 }} aria-label="Label" /></td>
                <td><input value={g.asset} onChange={(e) => setGen(i, { asset: e.target.value })} style={{ width: 90 }} aria-label="Asset ID" /></td>
                <td>
                  <select value={g.comap_unit_name} onChange={(e) => setGen(i, { comap_unit_name: e.target.value })} aria-label="ComAp unit" style={{ maxWidth: 240 }}>
                    <option value="">Choose…</option>
                    {g.comap_unit_name && !units.includes(g.comap_unit_name) && <option value={g.comap_unit_name}>{g.comap_unit_name} (not in ComAp)</option>}
                    {units.map((u) => <option key={u} value={u} disabled={!!usedBy[u] || (taken.has(u) && u !== g.comap_unit_name)}>{u}{usedBy[u] ? ` (used by ${usedBy[u]})` : ""}</option>)}
                  </select>
                </td>
                <td className="n"><input type="number" min={0} value={g.kva || ""} onChange={(e) => setGen(i, { kva: Number(e.target.value) })} style={{ width: 80 }} aria-label="Prime kVA" /></td>
                <td><select value={g.role} onChange={(e) => setGen(i, { role: e.target.value })} aria-label="Role">{ROLES.map((r) => <option key={r}>{r}</option>)}</select></td>
                <td>
                  <select value={g.fuel_source} onChange={(e) => setGen(i, { fuel_source: e.target.value, fuel_curve: e.target.value === "estimate" ? (g.fuel_curve || (curves.includes(g.model) ? g.model : "")) : "" })} aria-label="Fuel source">
                    <option value="meter">ECU</option><option value="estimate">Estimate (fuel curve)</option>
                  </select>
                  {g.fuel_source === "estimate" && (
                    <select value={g.fuel_curve} onChange={(e) => setGen(i, { fuel_curve: e.target.value })} aria-label="Fuel curve" style={{ display: "block", marginTop: 4, maxWidth: 200 }}>
                      <option value="">Choose curve…</option>{curves.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  )}
                </td>
                <td><input value={g.model} onChange={(e) => setGen(i, { model: e.target.value })} style={{ width: 170 }} aria-label="Make and model" /></td>
                <td><input type="checkbox" checked={g.active} onChange={(e) => setGen(i, { active: e.target.checked })} aria-label="Active" /></td>
                <td><button type="button" className="ghost" onClick={() => setF((x) => ({ ...x, generators: x.generators.filter((_, j) => j !== i) }))}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table></div>
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>Prime kVA is the nameplate prime rating; prime kW = kVA × 0.8. Fuel: ECU uses the engine’s fuel-used figure (only ECU engines meter fuel reasonably accurately). Estimate works fuel out from each minute’s load using the chosen curve (set curves up under Admin → Fuel curves); it is labelled Estimated Value. Removing a generator keeps its history.</p>
      </section>

      <div className="row">
        <button type="button" onClick={save} disabled={pending}>{pending ? "Saving…" : "Save station"}</button>
        {msg.ok && <span style={{ color: "var(--green)" }}>{msg.ok}</span>}
        {msg.error && <span style={{ color: "var(--red)" }}>{msg.error}</span>}
      </div>
    </>
  );
}
