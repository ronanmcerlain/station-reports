"use client";
import { useEffect, useState } from "react";

type Gen = { label: string; asset: string; kw?: number | null; pctPrime?: number | null; engineState?: string | null; breakerState?: string | null; fuelPct?: number | null; alarms?: { reason: string; active: boolean }[]; error?: string };
type Resp = { at?: string; gens?: Gen[]; error?: string };

const running = (s?: string | null) => !!s && /loaded|running|unloading|warming|cooling/i.test(s);

export function LiveStatus({ stationKey }: { stationKey: string }) {
  const [data, setData] = useState<Resp | null>(null);
  useEffect(() => {
    let stop = false;
    const load = () => fetch(`/api/station/${stationKey}/live`, { cache: "no-store" }).then((r) => r.json()).then((j) => !stop && setData(j)).catch(() => !stop && setData({ error: "Couldn't reach the server." }));
    load();
    const t = setInterval(load, 60_000);
    return () => { stop = true; clearInterval(t); };
  }, [stationKey]);

  return (
    <section className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>Right now</h2>
        <span className="muted" style={{ fontSize: 12 }}>{data?.at ? `Updated ${new Date(data.at).toLocaleTimeString("en-AU", { timeZone: "Australia/Perth", hour: "2-digit", minute: "2-digit" })} AWST · refreshes every minute` : "Loading…"}</span>
      </div>
      {data?.error && <p style={{ margin: 0, color: "var(--red)" }}>{data.error}</p>}
      {data?.gens && (
        <div className="tw"><table>
          <thead><tr><th>Set</th><th>State</th><th className="n">Load (kW)</th><th className="n">% prime</th><th>Breaker</th><th className="n">Fuel tank</th><th>Alarms</th></tr></thead>
          <tbody>{data.gens.map((g) => (
            <tr key={g.label}>
              <td>{g.label} ({g.asset})</td>
              {g.error ? <td colSpan={6} className="muted">{g.error}</td> : <>
                <td><span className={`chip ${running(g.engineState) ? "ok" : "info"}`}>{g.engineState ?? "–"}</span></td>
                <td className="n">{g.kw == null ? "–" : Math.round(g.kw).toLocaleString("en-AU")}</td>
                <td className="n">{g.pctPrime == null ? "–" : `${Math.round(g.pctPrime)}%`}</td>
                <td>{g.breakerState ?? "–"}</td>
                <td className="n">{g.fuelPct == null ? "–" : `${Math.round(g.fuelPct)}%`}</td>
                <td>
                  {!g.alarms?.length ? <span className="chip ok">None</span> : (
                    <ul style={{ margin: 0, paddingLeft: 16, fontSize: 13 }}>
                      {g.alarms.map((a, i) => <li key={i} style={{ fontWeight: a.active ? 700 : 400 }}>{a.reason}</li>)}
                    </ul>
                  )}
                </td>
              </>}
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </section>
  );
}

export function RefreshButton({ stationKey }: { stationKey: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  return (
    <button className="ghost" disabled={state === "busy"} onClick={async () => {
      setState("busy");
      try { const r = await fetch(`/api/admin/refresh?station=${stationKey}`, { method: "POST" }); const j = await r.json(); setState(j.ok ? "done" : "error"); if (j.ok) location.reload(); }
      catch { setState("error"); }
    }}>{state === "busy" ? "Fetching from ComAp…" : state === "error" ? "Refresh failed, try again" : "Refresh now"}</button>
  );
}
