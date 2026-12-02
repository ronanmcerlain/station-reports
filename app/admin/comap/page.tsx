"use client";
import { useState } from "react";
import type { DiscoveryResult } from "../../../src/comap/discover";

type Resp = { settings: Record<string, boolean>; result?: DiscoveryResult; error?: string };

const LABELS: Record<string, string> = {
  COMAP_KEY: "Comap-Key (subscription key)",
  COMAP_CLIENT_ID: "Client ID",
  COMAP_SECRET: "Secret",
  COMAP_LOGIN_ID: "Login ID (WebSupervisor user name)",
};

export default function ComapTest() {
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<Resp | null>(null);
  const [unit, setUnit] = useState("");
  const [max, setMax] = useState("3");

  async function run() {
    setBusy(true);
    try {
      const q = new URLSearchParams({ max });
      if (unit) q.set("unit", unit);
      const r = await fetch(`/api/admin/comap-test?${q}`, { cache: "no-store" });
      const text = await r.text();
      try {
        setData(JSON.parse(text));
      } catch {
        const why = r.status === 504 ? "the test took too long and the server stopped it. Try fewer units, or filter by name." : `the server replied with HTTP ${r.status}.`;
        setData({ settings: {}, error: `The test didn't finish: ${why}` });
      }
    } catch {
      setData({ settings: {}, error: "Couldn't reach the server. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  function download() {
    if (!data?.result) return;
    const blob = new Blob([JSON.stringify(data.result, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `comap-discovery-${data.result.generated.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const r = data?.result;
  return (
    <>
      <div>
        <span className="eyebrow">Silverstone admin</span>
        <h1>ComAp connection test</h1>
        <p className="muted" style={{ margin: "6px 0 0", maxWidth: "75ch" }}>
          Signs in to ComAp WebSupervisor, lists every controller this login can see, and reads the signals the
          monthly report needs. It only reads data.
        </p>
      </div>

      <section className="card">
        <div className="row">
          <div style={{ display: "grid", gap: 4 }}>
            <label htmlFor="unit">Only units whose name contains (optional)</label>
            <input id="unit" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="e.g. Paste" />
          </div>
          <div style={{ display: "grid", gap: 4 }}>
            <label htmlFor="max">Units to sample</label>
            <input id="max" type="number" min={1} max={50} value={max} onChange={(e) => setMax(e.target.value)} style={{ width: 90 }} />
          </div>
          <button onClick={run} disabled={busy} style={{ alignSelf: "end" }}>{busy ? "Testing…" : "Run connection test"}</button>
          {r && <button className="ghost" onClick={download} style={{ alignSelf: "end" }}>Download results (JSON)</button>}
        </div>
      </section>

      {data && (
        <section className="card">
          <h2>Settings in Vercel</h2>
          <div className="tw"><table><tbody>
            {Object.entries(LABELS).map(([k, l]) => (
              <tr key={k}><td>{l}</td><td><code>{k}</code></td><td>{data.settings[k] ? <span className="chip ok">Set</span> : <span className="chip fail">Missing</span>}</td></tr>
            ))}
          </tbody></table></div>
          {data.error && <p style={{ margin: 0, color: "var(--red)" }}>{data.error}</p>}
        </section>
      )}

      {r && (
        <>
          <section className="card">
            <h2>Steps</h2>
            <div className="tw"><table><tbody>
              {r.steps.map((s, i) => (
                <tr key={i}><td>{s.ok ? <span className="chip ok">OK</span> : <span className="chip fail">Failed</span>}</td><td>{s.step}</td><td className="muted">{s.detail}</td></tr>
              ))}
            </tbody></table></div>
          </section>

          {r.units.length > 0 && (
            <section className="card">
              <h2>Units visible to this login ({r.units.length})</h2>
              <div className="tw"><table><thead><tr><th>Name</th><th>Unit GUID</th></tr></thead><tbody>
                {r.units.map((u) => <tr key={u.unitGuid}><td>{u.name}</td><td><code>{u.unitGuid}</code></td></tr>)}
              </tbody></table></div>
            </section>
          )}

          {r.detail.map((d) => (
            <section className="card" key={d.unit.unitGuid}>
              <h2>{d.unit.name}</h2>
              <span className="muted">{d.valueCount} values exposed · {d.relevant.length} matched to report signals</span>
              <div className="tw"><table><thead><tr><th>Report signal</th><th>ComAp name</th><th>Current value</th><th>Value GUID</th></tr></thead><tbody>
                {d.relevant.map((v) => (
                  <tr key={v.valueGuid}><td>{v.matches.join(", ")}</td><td>{v.name}</td><td>{v.value} {v.unit}</td><td><code>{v.valueGuid}</code></td></tr>
                ))}
              </tbody></table></div>
              {Array.isArray(d.historySample) && (
                <div className="tw"><table><thead><tr><th>History (yesterday)</th><th>Points</th><th>Median interval</th></tr></thead><tbody>
                  {(d.historySample as { valueGuid: string; name?: string; points: number; medianIntervalSec: number | null }[]).map((h) => (
                    <tr key={h.valueGuid}><td>{h.name ?? h.valueGuid}</td><td>{h.points}</td><td>{h.medianIntervalSec == null ? "–" : `${h.medianIntervalSec} s`}</td></tr>
                  ))}
                </tbody></table></div>
              )}
              {Boolean(d.historySample) && !Array.isArray(d.historySample) && (
                <span className="chip warn">History: {String((d.historySample as { error?: string }).error)}</span>
              )}
            </section>
          ))}
        </>
      )}
    </>
  );
}
