import { NextResponse } from "next/server";
import { clientFromEnv, type Unit } from "../../../../../src/comap/client";
import { supabaseServer } from "../../../../../src/supabase/server";
import { SIGNALS } from "../../../../../src/report/signals";

export const dynamic = "force-dynamic";

const LIVE = {
  engineState: "BB2D1ADE-740E-488d-853B-6BA970D52E27",
  breakerState: "B7E5B9B1-9F5E-45c1-82F4-3A336F1F97FA",
  fuelLevel: "0dc2739f-0fc9-4a17-bc91-26e5dda19ed8",
  alarms: "5E36C1AA-A2B7-4264-96B5-BB975E48B547",
};
let unitsCache: { at: number; units: Unit[] } | null = null;

/** Current state of each set. Any signed-in user who can see the station (row-level security decides). */
export async function GET(_: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params;
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { data: st } = await sb.from("stations").select("id, prime_factor, generators(label, asset, comap_unit_name, kva, sort, active)").eq("key", key).maybeSingle();
  if (!st) return NextResponse.json({ error: "Station not found." }, { status: 404 });

  try {
    const client = clientFromEnv();
    if (!unitsCache || Date.now() - unitsCache.at > 10 * 60_000) unitsCache = { at: Date.now(), units: await client.units() };
    const gens = (st.generators as { label: string; asset: string; comap_unit_name: string; kva: number; sort: number; active: boolean }[])
      .filter((g) => g.active).sort((a, b) => a.sort - b.sort);
    const rows = await Promise.all(gens.map(async (g) => {
      const unit = unitsCache!.units.find((u) => u.name.trim() === g.comap_unit_name);
      if (!unit) return { label: g.label, asset: g.asset, error: "Not found in ComAp" };
      const vals = await client.values(unit.unitGuid, [SIGNALS.powerKw, LIVE.engineState, LIVE.breakerState, LIVE.fuelLevel, LIVE.alarms]);
      const v = (guid: string) => vals.find((x) => x.valueGuid.toLowerCase() === guid.toLowerCase());
      const kw = Number.parseFloat(String(v(SIGNALS.powerKw)?.value ?? ""));
      let alarms: string[] = [];
      const raw = v(LIVE.alarms)?.value;
      try { const a = typeof raw === "string" ? JSON.parse(raw) : raw; if (Array.isArray(a)) alarms = a.map((x) => (typeof x === "string" ? x : x?.name ?? x?.text ?? JSON.stringify(x))); } catch { if (raw) alarms = [String(raw)]; }
      const primeKw = g.kva * Number(st.prime_factor);
      return {
        label: g.label, asset: g.asset,
        kw: Number.isFinite(kw) ? kw : null,
        pctPrime: Number.isFinite(kw) ? (kw / primeKw) * 100 : null,
        engineState: v(LIVE.engineState)?.value ?? null,
        breakerState: v(LIVE.breakerState)?.value ?? null,
        fuelPct: v(LIVE.fuelLevel)?.value != null ? Number(v(LIVE.fuelLevel)!.value) : null,
        alarms,
        at: v(SIGNALS.powerKw)?.timeStamp ?? null,
      };
    }));
    return NextResponse.json({ at: new Date().toISOString(), gens: rows });
  } catch (e) {
    console.error("[live]", key, (e as Error).message);
    return NextResponse.json({ error: "Couldn't read live data from ComAp right now." }, { status: 200 });
  }
}
