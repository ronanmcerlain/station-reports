import { NextResponse } from "next/server";
import { clientFromEnv, ComapError } from "../../../../src/comap/client";
import { discover } from "../../../../src/comap/discover";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const VARS = ["COMAP_KEY", "COMAP_CLIENT_ID", "COMAP_SECRET", "COMAP_LOGIN_ID"] as const;

/** Runs the ComAp connection test. Reports which settings are present (never their values). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const settings = Object.fromEntries(VARS.map((k) => [k, Boolean(process.env[k])]));
  if (VARS.some((k) => !process.env[k])) {
    return NextResponse.json({ settings, error: "Some ComAp settings are missing in the Vercel environment." }, { status: 200 });
  }
  try {
    const result = await discover(clientFromEnv(), {
      unitFilter: url.searchParams.get("unit") || undefined,
      maxUnits: Math.min(Number(url.searchParams.get("max") || 3), 50),
      historyUnits: 3,
    });
    return NextResponse.json({ settings, result });
  } catch (e) {
    const msg = e instanceof ComapError ? e.message : "Unexpected error while testing the ComAp connection.";
    return NextResponse.json({ settings, error: msg }, { status: 200 });
  }
}
