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
    try {
      const r = await syncHours(admin, maintainxFromEnv());
      await admin.from("maintainx_syncs").insert({ sent: r.sent, skipped: r.skipped });
    } catch (e) {
      await admin.from("maintainx_syncs").insert({ sent: 0, error: (e as Error).message });
    }
  });
  return NextResponse.json({ ok: true }, { status: 202 });
}
