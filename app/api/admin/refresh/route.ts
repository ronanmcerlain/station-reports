import { NextResponse } from "next/server";
import { clientFromEnv } from "../../../../src/comap/client";
import { supabaseAdmin } from "../../../../src/supabase/admin";
import { refreshStations } from "../../../../src/report/refresh";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Silverstone-only (middleware): refresh one station now. */
export async function POST(req: Request) {
  const key = new URL(req.url).searchParams.get("station") ?? undefined;
  try {
    const results = await refreshStations(supabaseAdmin(), clientFromEnv(), { key, maxDays: 12 });
    return NextResponse.json({ ok: true, results });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 200 });
  }
}
