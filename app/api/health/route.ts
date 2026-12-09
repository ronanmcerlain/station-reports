import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../src/supabase/admin";
import { loadHealth } from "../../../src/report/health";

export const dynamic = "force-dynamic";

/**
 * For an uptime monitor (e.g. UptimeRobot, free): 200 when data collection is working, 503 when it isn't.
 * Public, so it says only whether things are healthy and when data last refreshed; details are on the admin pages.
 */
export async function GET() {
  try {
    const h = await loadHealth(supabaseAdmin());
    return NextResponse.json({ ok: h.ok, lastRefresh: h.lastOkRefresh }, { status: h.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
