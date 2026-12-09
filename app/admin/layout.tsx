import { Suspense } from "react";
import { supabaseAdmin } from "../../src/supabase/admin";
import { loadHealth } from "../../src/report/health";

// Admin pages always render on request, so the health banner is current (never baked in at build time).
export const dynamic = "force-dynamic";

/** Every admin page starts with a warning when data collection or the MaintainX sync isn't working. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={null}><HealthBanner /></Suspense>
      {children}
    </>
  );
}

async function HealthBanner() {
  const h = await loadHealth(supabaseAdmin()).catch((e) => ({ ok: false, problems: [{ level: "error" as const, text: `Couldn't check system health: ${(e as Error).message}` }] }));
  if (!h.problems.length) return null;
  const bad = h.problems.some((p) => p.level === "error");
  return (
    <section role="status" className="card" style={{ borderColor: bad ? "var(--red)" : "var(--amber)", background: bad ? "var(--red-bg)" : "var(--amber-bg)", gap: 6, marginBottom: 12 }}>
      {h.problems.map((p, i) => <div key={i} style={{ fontSize: 14, color: "var(--text)" }}><strong style={{ color: p.level === "error" ? "var(--red)" : "var(--amber)" }}>{p.level === "error" ? "Problem" : "Warning"}:</strong> {p.text}</div>)}
    </section>
  );
}
