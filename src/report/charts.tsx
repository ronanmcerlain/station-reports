/** Server-rendered SVG charts for the monthly report (theme-aware via CSS variables, print-friendly). */
import type { FleetResult } from "./calc.ts";

const n = (v: number | null | undefined, d = 0) => (v == null || !Number.isFinite(v) ? "–" : v.toLocaleString("en-AU", { minimumFractionDigits: d, maximumFractionDigits: d }));
const nice = (max: number) => { if (max <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(max))); const m = max / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
const T = { fontSize: 11, fill: "var(--muted)" } as const;

export function Bars({ cats, series, refs = [], dec = 0, max }: {
  cats: string[]; series: { name: string; vals: (number | null)[]; color: string }[]; refs?: { v: number; color: string }[]; dec?: number; max?: number;
}) {
  const W = 420, H = 220, L = 46, R = 10, Tp = 16, B = 26, pw = W - L - R, ph = H - Tp - B;
  const top = max ?? nice(Math.max(1, ...series.flatMap((s) => s.vals.map((v) => v ?? 0)), ...refs.map((r) => r.v)) * 1.1);
  const y = (v: number) => Tp + ph - (Math.min(v, top) / top) * ph;
  const gw = pw / cats.length, bw = (gw * 0.7) / series.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" style={{ width: "100%", height: "auto", display: "block" }}>
      {[0, 1, 2, 3, 4].map((k) => { const v = (top * k) / 4; return <g key={k}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--line)" /><text x={L - 6} y={y(v) + 4} textAnchor="end" {...T}>{n(v, top < 10 ? 1 : 0)}</text></g>; })}
      {cats.map((c, i) => (
        <g key={c}>
          {series.map((s, j) => { const v = s.vals[i] ?? 0; const x = L + gw * i + gw * 0.15 + bw * j; return (
            <g key={s.name}><rect x={x} y={y(v)} width={Math.max(1, bw - 2)} height={y(0) - y(v)} fill={s.color} /><text x={x + (bw - 2) / 2} y={y(v) - 4} textAnchor="middle" fontSize="10" fill="var(--muted)">{n(s.vals[i], dec)}</text></g>
          ); })}
          <text x={L + gw * i + gw / 2} y={H - 8} textAnchor="middle" {...T}>{c}</text>
        </g>
      ))}
      {refs.map((r, i) => <line key={i} x1={L} x2={W - R} y1={y(r.v)} y2={y(r.v)} stroke={r.color} strokeDasharray="5 4" strokeWidth="1.5" />)}
      <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="var(--grey)" />
    </svg>
  );
}

export function StackBars({ cats, series, unit = "h" }: { cats: string[]; series: { name: string; vals: number[]; color: string }[]; unit?: string }) {
  const W = 420, rowH = 30, Tp = 6, L = 44, R = 50, H = Tp + cats.length * rowH + 22, pw = W - L - R;
  const tot = cats.map((_, i) => series.reduce((a, s) => a + (s.vals[i] ?? 0), 0));
  const top = nice(Math.max(1, ...tot)), x = (v: number) => L + (v / top) * pw;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" style={{ width: "100%", height: "auto", display: "block" }}>
      {[0, 1, 2, 3, 4].map((k) => { const v = (top * k) / 4; return <g key={k}><line x1={x(v)} x2={x(v)} y1={Tp} y2={H - 18} stroke="var(--line)" /><text x={x(v)} y={H - 5} textAnchor="middle" {...T}>{n(v)}</text></g>; })}
      {cats.map((c, i) => { let acc = 0; const yy = Tp + i * rowH + 6; return (
        <g key={c}>
          {series.map((s) => { const v = s.vals[i] ?? 0; const el = <rect key={s.name} x={x(acc)} y={yy} width={Math.max(0, x(acc + v) - x(acc))} height={rowH - 12} fill={s.color}><title>{`${c} ${s.name}: ${n(v, 1)} ${unit}`}</title></rect>; acc += v; return el; })}
          <text x={L - 6} y={yy + (rowH - 12) / 2 + 4} textAnchor="end" {...T}>{c}</text>
          <text x={x(acc) + 4} y={yy + (rowH - 12) / 2 + 4} fontSize="10" fill="var(--muted)">{n(acc, 1)} {unit}</text>
        </g>
      ); })}
    </svg>
  );
}

export function DailyChart({ daily, days, startDay = 1 }: { daily: FleetResult["daily"]; days: number; startDay?: number }) {
  const W = 860, H = 220, L = 40, R = 48, Tp = 12, B = 28, pw = W - L - R, ph = H - Tp - B, gw = pw / days;
  const top = nice(Math.max(10, ...daily.map((d) => d.peakKw ?? 0)) * 1.05);
  const yh = (h: number) => Tp + ph - (h / 24) * ph, yk = (k: number) => Tp + ph - (k / top) * ph;
  const cx = (d: number) => L + gw * (d - startDay) + gw / 2;
  const ds = daily.map((d) => ({ ...d, day: d.day + startDay - 1 }));
  const pts = ds.filter((d) => d.avgKw != null).map((d) => `${cx(d.day)},${yk(d.avgKw!)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" style={{ width: "100%", height: "auto", display: "block" }}>
      {[0, 6, 12, 18, 24].map((h) => <g key={h}><line x1={L} x2={W - R} y1={yh(h)} y2={yh(h)} stroke="var(--line)" /><text x={L - 6} y={yh(h) + 4} textAnchor="end" {...T}>{h}</text></g>)}
      {[0, 0.5, 1].map((f) => <text key={f} x={W - R + 6} y={yk(top * f) + 4} {...T}>{n(top * f)}</text>)}
      {ds.map((d) => (
        <g key={d.day}>
          {d.hours > 0 && <rect x={cx(d.day) - gw * 0.32} y={yh(d.hours)} width={gw * 0.64} height={yh(0) - yh(d.hours)} fill="var(--blue50)" />}
          {d.peakKw != null && <rect x={cx(d.day) - 3} y={yk(d.peakKw) - 3} width="6" height="6" fill="var(--red)" />}
          {(d.day - startDay) % 2 === 0 && <text x={cx(d.day)} y={H - 10} textAnchor="middle" {...T}>{d.day}</text>}
        </g>
      ))}
      {pts && <polyline points={pts} fill="none" stroke="var(--blue)" strokeWidth="2" />}
      <text x={L - 32} y={Tp - 2} {...T}>Hours</text><text x={W - R + 6} y={Tp - 2} {...T}>kW</text>
    </svg>
  );
}

export function CompareBars({ items, prevLabel, curLabel }: { items: { name: string; prev: number; cur: number; dec?: number }[]; prevLabel: string; curLabel: string }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 8 }}>
      {items.map((it) => {
        const W = 160, H = 110, top = Math.max(it.prev, it.cur, 1e-9) * 1.2, y = (v: number) => H - 18 - (v / top) * (H - 30);
        return (
          <div key={it.name}>
            <div style={{ fontSize: 11, color: "var(--muted)", textAlign: "center" }}>{it.name}</div>
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
              <rect x="28" y={y(it.prev)} width="42" height={H - 18 - y(it.prev)} fill="var(--grey)" /><rect x="90" y={y(it.cur)} width="42" height={H - 18 - y(it.cur)} fill="var(--blue)" />
              <text x="49" y={y(it.prev) - 4} textAnchor="middle" fontSize="10" fill="var(--muted)">{n(it.prev, it.dec ?? 0)}</text>
              <text x="111" y={y(it.cur) - 4} textAnchor="middle" fontSize="10" fill="var(--muted)">{n(it.cur, it.dec ?? 0)}</text>
              <line x1="18" x2="142" y1={H - 18} y2={H - 18} stroke="var(--grey)" />
              <text x="49" y={H - 4} textAnchor="middle" {...T}>{prevLabel.slice(0, 3)}</text><text x="111" y={H - 4} textAnchor="middle" {...T}>{curLabel.slice(0, 3)}</text>
            </svg>
          </div>
        );
      })}
    </div>
  );
}

export function Legend({ items }: { items: [string, string][] }) {
  return <div className="legend">{items.map(([l, c]) => <span key={l}><i style={{ background: c }} />{l}</span>)}</div>;
}
