import { after, NextResponse } from "next/server";
import { clientFromEnv } from "../../../../src/comap/client";
import { supabaseAdmin } from "../../../../src/supabase/admin";
import { withLease } from "../../../../src/supabase/lease";
import { refreshStations } from "../../../../src/report/refresh";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Called every 15 minutes by the Supabase pg_cron job (supabase/migrations/0003). The secret is checked against
 * Supabase Vault. Replies straight away and carries on in the background; each run is logged in
 * public.refresh_runs (a run Vercel stops part-way is marked "timeout" by the watchdog in migration 0015).
 * Only one refresh runs at a time.
 */
export async function GET(req: Request) {
  // Secret comes in x-refresh-key (survives redirects, unlike Authorization) or as a bearer token.
  const token = req.headers.get("x-refresh-key") ?? (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const admin = supabaseAdmin();
  const { data: ok } = await admin.rpc("check_cron_secret", { s: token });
  // Refusals aren't logged: anyone can call this address, and logging each call would let them fill the table.
  if (!ok) return NextResponse.json({ error: "Not allowed." }, { status: 401 });

  after(async () => {
    const done = await withLease(admin, "refresh", 290, async () => {
      const { data: run } = await admin.from("refresh_runs").insert({ source: "schedule" }).select("id").single();
      let outcome = "ok", detail: unknown;
      try {
        // ?from=YYYY-MM-DD back-fills from that date (at most 120 days back); normally last month and this month.
        const from = new URL(req.url).searchParams.get("from") ?? undefined;
        const ok120 = from && /^\d{4}-\d{2}-\d{2}$/.test(from) && Date.now() - Date.parse(from + "T00:00:00Z") < 120 * 86_400_000;
        const results = await refreshStations(admin, clientFromEnv(), { maxDays: ok120 ? 90 : 40, budgetMs: 200_000, from: ok120 ? from : undefined });
        if (results.some((r) => r.errors.length)) outcome = results.every((r) => r.fetched.length === 0) ? "failed" : "partial";
        detail = results;
      } catch (e) {
        outcome = "failed";
        detail = { error: (e as Error).message };
      }
      if (run) await admin.from("refresh_runs").update({ finished_at: new Date().toISOString(), outcome, detail }).eq("id", run.id);
    });
    if (!done) await admin.from("refresh_runs").insert({ source: "schedule", outcome: "skipped", finished_at: new Date().toISOString(), detail: { reason: "previous refresh still running" } });
  });
  return NextResponse.json({ ok: true }, { status: 202 });
}
