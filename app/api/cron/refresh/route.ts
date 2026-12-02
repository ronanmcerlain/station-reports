import { after, NextResponse } from "next/server";
import { clientFromEnv } from "../../../../src/comap/client";
import { supabaseAdmin } from "../../../../src/supabase/admin";
import { refreshStations } from "../../../../src/report/refresh";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Called every 15 minutes by the Supabase pg_cron job (supabase/migrations/0003). The bearer secret is checked
 * against Supabase Vault. Replies straight away and carries on in the background; every call is logged in
 * public.refresh_runs.
 */
export async function GET(req: Request) {
  // Secret comes in x-refresh-key (survives redirects, unlike Authorization) or as a bearer token.
  const token = req.headers.get("x-refresh-key") ?? (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const admin = supabaseAdmin();
  const { data: ok, error } = await admin.rpc("check_cron_secret", { s: token });
  if (!ok) {
    const reason = !token ? "no bearer token" : error ? `secret check error: ${error.message}` : "secret does not match";
    await admin.from("refresh_runs").insert({ source: "schedule", outcome: "refused", finished_at: new Date().toISOString(), detail: { reason, tokenLength: token.length } });
    return NextResponse.json({ error: "Not allowed.", reason, tokenLength: token.length }, { status: 401 });
  }
  const { data: run } = await admin.from("refresh_runs").insert({ source: "schedule" }).select("id").single();

  after(async () => {
    let outcome = "ok", detail: unknown;
    try {
      const results = await refreshStations(admin, clientFromEnv(), { maxDays: 25 });
      if (results.some((r) => r.errors.length)) outcome = results.every((r) => r.fetched.length === 0) ? "failed" : "partial";
      detail = results;
    } catch (e) {
      outcome = "failed";
      detail = { error: (e as Error).message };
    }
    if (run) await admin.from("refresh_runs").update({ finished_at: new Date().toISOString(), outcome, detail }).eq("id", run.id);
  });
  return NextResponse.json({ ok: true, run: run?.id ?? null }, { status: 202 });
}
