import { after, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../src/supabase/admin";
import { maintainxFromEnv } from "../../../../src/maintainx/client";
import { syncHours } from "../../../../src/maintainx/hours";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Daily (Supabase pg_cron, see migration 0014): ComAp engine hours → MaintainX meters, for sets with sync on. */
export async function GET(req: Request) {
  const token = req.headers.get("x-refresh-key") ?? "";
  const admin = supabaseAdmin();
  const { data: ok } = await admin.rpc("check_cron_secret", { s: token });
  if (!ok) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  after(async () => {
    // Logged at the start, so a run that's stopped part-way still shows (the watchdog marks it timed out).
    const { data: row } = await admin.from("maintainx_syncs").insert({ sent: 0 }).select("id").single();
    const finish = (patch: Record<string, unknown>) =>
      row ? admin.from("maintainx_syncs").update({ ...patch, finished_at: new Date().toISOString() }).eq("id", row.id) : null;
    try {
      const r = await syncHours(admin, maintainxFromEnv());
      await finish({ sent: r.sent, skipped: r.skipped });
    } catch (e) {
      await finish({ error: (e as Error).message });
    }
  });
  return NextResponse.json({ ok: true }, { status: 202 });
}
