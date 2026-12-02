import { after, NextResponse } from "next/server";
import { clientFromEnv } from "../../../../src/comap/client";
import { supabaseAdmin } from "../../../../src/supabase/admin";
import { refreshStations } from "../../../../src/report/refresh";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Called every 15 minutes by the Supabase pg_cron job (supabase/migrations/0003). The bearer secret is checked
 * against Supabase Vault. Replies straight away and carries on in the background, so the caller isn't held open.
 */
export async function GET(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const admin = supabaseAdmin();
  const { data: ok, error } = await admin.rpc("check_cron_secret", { s: token });
  if (error) console.error("[refresh] secret check failed:", error.message);
  if (!ok) {
    // Say why, without revealing anything secret, so a misconfigured scheduler is easy to diagnose.
    const reason = !token ? "no bearer token" : error ? `secret check error: ${error.message}` : "secret does not match";
    return NextResponse.json({ error: "Not allowed.", reason, tokenLength: token.length }, { status: 401 });
  }

  after(async () => {
    const t = Date.now();
    try {
      const results = await refreshStations(admin, clientFromEnv(), { maxDays: 10 });
      for (const r of results) console.log(`[refresh] ${r.station}: stored ${r.fetched.length} day(s), ${r.pending} still to fetch${r.errors.length ? `; errors: ${r.errors.join(" | ")}` : ""}`);
    } catch (e) {
      console.error("[refresh] failed:", (e as Error).message);
    }
    console.log(`[refresh] finished in ${Math.round((Date.now() - t) / 1000)} s`);
  });
  return NextResponse.json({ ok: true, started: new Date().toISOString() }, { status: 202 });
}
