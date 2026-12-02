import { ComapError, type ComapClient, type Unit, type Value } from "./client.ts";

/** Error text plus ComAp's response body (never contains our credentials). */
function errDetail(e: unknown): string {
  const msg = (e as Error)?.message ?? String(e);
  const body = e instanceof ComapError && e.body ? ` | ComAp said: ${e.body.slice(0, 300)}` : "";
  console.error(`[comap] ${msg}${body}`);
  return msg + body;
}

/** Signals the monthly report needs, matched on the value name ComAp returns. */
export const WANTED: Record<string, RegExp> = {
  activePower: /^(act(ual)?\s*power|P\s*gen|Gen\s*kW)$/i,
  energyKWh: /kWh/i,
  runHours: /run\s*hours|engine\s*hours/i,
  fuel: /fuel\s*(cons|used|rate|consumption|total)|fuel\s*l\b/i,
  fuelLevel: /fuel\s*level/i,
  engineState: /engine\s*state/i,
  breakerState: /breaker|GCB/i,
  starts: /number\s*of\s*starts|num\s*starts/i,
  current: /^I\s*L\d|current/i,
  nominalPower: /nominal\s*power|nomin\s*power/i,
};
const HISTORY_KINDS = ["activePower", "energyKWh", "runHours", "fuel"];

export function classify(v: Pick<Value, "name">): string[] {
  return Object.entries(WANTED).filter(([, re]) => re.test(v.name)).map(([k]) => k);
}

export interface DiscoveryStep { step: string; ok: boolean; detail?: string }
export interface UnitDiscovery {
  unit: Unit;
  info: unknown;
  valueCount: number;
  values: Value[];
  relevant: (Value & { matches: string[] })[];
  historySample: unknown;
}
export interface DiscoveryResult {
  generated: string;
  steps: DiscoveryStep[];
  units: Unit[];
  detail: UnitDiscovery[];
}

/**
 * Sign in, list units and, for the selected units, list signals and sample yesterday's
 * history to measure the logging interval. Never includes credentials in the result.
 */
export async function discover(
  client: ComapClient,
  opts: { unitFilter?: string; maxUnits?: number; historyUnits?: number; concurrency?: number; log?: (s: string) => void } = {},
): Promise<DiscoveryResult> {
  const log = opts.log ?? (() => {});
  const now = new Date();
  const res: DiscoveryResult = { generated: now.toISOString(), steps: [], units: [], detail: [] };

  try {
    await client.getToken();
    res.steps.push({ step: "Sign in to ComAp Cloud Identity", ok: true });
    log("Signed in.");
  } catch (e) {
    res.steps.push({ step: "Sign in to ComAp Cloud Identity", ok: false, detail: errDetail(e) });
    return res;
  }

  try {
    res.units = await client.units();
    res.steps.push({ step: "List units", ok: true, detail: `${res.units.length} unit(s) visible to this login` });
    log(`${res.units.length} unit(s).`);
  } catch (e) {
    res.steps.push({ step: "List units", ok: false, detail: errDetail(e) });
    return res;
  }

  const f = opts.unitFilter?.toLowerCase();
  const picked = (f ? res.units.filter((u) => u.name.toLowerCase().includes(f)) : res.units).slice(0, opts.maxUnits ?? 3);
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);

  const historyFor = new Set(picked.slice(0, opts.historyUnits ?? 3).map((u) => u.unitGuid));
  const results: { order: number; detail?: UnitDiscovery; step: DiscoveryStep }[] = [];

  async function one(u: Unit, order: number) {
    try {
      const info = await client.info(u.unitGuid).catch((e) => ({ error: String(e) }));
      const values = await client.values(u.unitGuid);
      const relevant = values.map((v) => ({ ...v, matches: classify(v) })).filter((v) => v.matches.length);
      log(`${u.name}: ${values.length} values, ${relevant.length} relevant.`);
      let historySample: unknown = null;
      const guids = relevant.filter((m) => m.matches.some((k) => HISTORY_KINDS.includes(k))).map((m) => m.valueGuid).slice(0, 10);
      if (guids.length && historyFor.has(u.unitGuid)) {
        try {
          const hist = await client.history(u.unitGuid, dayStart, dayEnd, guids);
          historySample = hist.map((s) => {
            const gaps = s.history.slice(1).map((h, i) => (Date.parse(h.validFrom) - Date.parse(s.history[i].validFrom)) / 1000).sort((a, b) => a - b);
            return {
              valueGuid: s.valueGuid, name: s.name, unit: s.unit, points: s.history.length,
              medianIntervalSec: gaps.length ? gaps[Math.floor(gaps.length / 2)] : null,
              first: s.history[0] ?? null, last: s.history[s.history.length - 1] ?? null,
            };
          });
        } catch (e) {
          historySample = { error: errDetail(e) };
        }
      }
      results.push({ order, detail: { unit: u, info, valueCount: values.length, values, relevant, historySample },
        step: { step: `Read signals: ${u.name}`, ok: true, detail: `${values.length} values, ${relevant.length} relevant` } });
    } catch (e) {
      results.push({ order, step: { step: `Read signals: ${u.name}`, ok: false, detail: errDetail(e) } });
    }
  }

  // Read several units at once to stay well inside the server time limit.
  const queue = picked.map((u, i) => [u, i] as const);
  const workers = Array.from({ length: Math.min(opts.concurrency ?? 4, queue.length) }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) await one(item[0], item[1]);
  });
  await Promise.all(workers);
  results.sort((a, b) => a.order - b.order);
  for (const r of results) { res.steps.push(r.step); if (r.detail) res.detail.push(r.detail); }
  return res;
}
