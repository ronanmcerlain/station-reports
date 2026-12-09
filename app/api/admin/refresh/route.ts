import { NextResponse } from "next/server";
import { clientFromEnv } from "../../../../src/comap/client";
import { supabaseAdmin } from "../../../../src/supabase/admin";
import { refreshStations } from "../../../../src/report/refresh";
import { withLease } from "../../../../src/supabase/lease";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Silverstone-only (middleware): refresh one station now. */
export async function POST(req: Request) {
  const key = new URL(req.url).searchParams.get("station") ?? undefined;
  const admin = supabaseAdmin();
  const done = await withLease(admin, "refresh", 290, async () => {
    const { data: run } = await admin.from("refresh_runs").insert({ source: "manual" }).select("id").single();
    try {
      const results = await refreshStations(admin, clientFromEnv(), { key, maxDays: 12, budgetMs: 200_000 });
      const outcome = results.some((r) => r.errors.length) ? "partial" : "ok";
      if (run) await admin.from("refresh_runs").update({ finished_at: new Date().toISOString(), outcome, detail: results }).eq("id", run.id);
      return NextResponse.json({ ok: true, results });
    } catch (e) {
      if (run) await admin.from("refresh_runs").update({ finished_at: new Date().toISOString(), outcome: "failed", detail: { error: (e as Error).message } }).eq("id", run.id);
      return NextResponse.json({ error: (e as Error).message }, { status: 200 });
    }
  });
  return done?.value ?? NextResponse.json({ error: "The scheduled refresh is running right now. Try again in a couple of minutes." }, { status: 200 });
}
