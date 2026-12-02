import { NextResponse } from "next/server";
import { clientFromEnv, ComapError } from "../../../../src/comap/client";
import { importMonth } from "../../../../src/report/import";
import { OCT_2026_EXPECTED, STATIONS } from "../../../../src/report/stations";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Runs the monthly import for one station and returns the figures (nothing is saved yet). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const st = STATIONS[url.searchParams.get("station") ?? ""];
  const m = /^(\d{4})-(\d{2})$/.exec(url.searchParams.get("month") ?? "");
  if (!st || !m) return NextResponse.json({ error: "Choose a station and a month (YYYY-MM)." }, { status: 400 });
  const year = Number(m[1]), month = Number(m[2]);
  try {
    const result = await importMonth(clientFromEnv(), st, year, month);
    const expected = year === 2026 && month === 10 ? OCT_2026_EXPECTED[st.key] ?? null : null;
    return NextResponse.json({ station: { key: st.key, name: st.name }, result, expected });
  } catch (e) {
    const msg = e instanceof ComapError ? `${e.message}${e.body ? ` | ComAp said: ${e.body.slice(0, 300)}` : ""}` : String((e as Error)?.message ?? e);
    console.error(`[import] ${st.key} ${year}-${month}: ${msg}`);
    return NextResponse.json({ error: msg }, { status: 200 });
  }
}
