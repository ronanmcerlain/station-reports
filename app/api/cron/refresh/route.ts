import { NextResponse } from "next/server";
import { clientFromEnv } from "../../../../src/comap/client";
import { supabaseAdmin } from "../../../../src/supabase/admin";
import { refreshStations } from "../../../../src/report/refresh";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Called every 15 minutes by the Supabase pg_cron job (see supabase/migrations/0003). Sends Authorization: Bearer <CRON_SECRET>. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const results = await refreshStations(supabaseAdmin(), clientFromEnv(), { maxDays: 10 });
  for (const r of results) if (r.errors.length) console.error(`[refresh] ${r.station}: ${r.errors.join(" | ")}`);
  return NextResponse.json({ ok: true, results });
}
