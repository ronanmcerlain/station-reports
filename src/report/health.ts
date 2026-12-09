import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface HealthProblem { level: "error" | "warn"; text: string }
export interface Health { ok: boolean; problems: HealthProblem[]; lastOkRefresh: string | null }

const H = 3_600_000;
const perth = (iso: string) => new Date(iso).toLocaleString("en-AU", { timeZone: "Australia/Perth", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const ago = (ms: number) => (ms < 2 * H ? `${Math.round(ms / 60_000)} min` : ms < 48 * H ? `${Math.round(ms / H)} h` : `${Math.round(ms / (24 * H))} days`);

interface Run { started_at: string; finished_at: string | null; outcome: string; source: string; detail: unknown }

/** Pure rules, so they can be tested. */
export function assessHealth(input: {
  now: number;
  runs: Run[];                                      // newest first, last ~24 h
  lastOk: string | null;                            // finished_at of the last ok/partial run
  mxSyncOn: boolean;
  mxLast: { ran_at: string; finished_at: string | null; error: string | null } | null;
  stale: { name: string; asOf: string | null }[];   // active stations and their latest data time
}): Health {
  const { now } = input;
  const problems: HealthProblem[] = [];
  const sched = input.runs.filter((r) => r.source === "schedule" && r.outcome !== "skipped");
  const errOf = (r: Run) => {
    const d = r.detail as { error?: string } | { errors?: string[] }[] | null;
    if (d && !Array.isArray(d) && d.error) return d.error;
    if (Array.isArray(d)) return d.flatMap((x) => x.errors ?? [])[0] ?? null;
    return null;
  };

  // The schedule itself: pg_cron should start a run every 15 minutes.
  const lastStart = input.runs[0]?.started_at;
  if (!lastStart || now - Date.parse(lastStart) > 45 * 60_000)
    problems.push({ level: "error", text: `The 15-minute data refresh hasn't started since ${lastStart ? perth(lastStart) : "records began"}. Check the Supabase scheduled job.` });

  const okAge = input.lastOk ? now - Date.parse(input.lastOk) : Infinity;
  const failedInARow = sched.findIndex((r) => r.outcome !== "failed" && r.outcome !== "timeout");
  const nFailed = failedInARow === -1 ? sched.length : failedInARow;
  if (okAge > 2 * H) {
    const e = sched.find((r) => r.outcome === "failed" || r.outcome === "timeout");
    problems.push({ level: "error", text: `No successful data refresh for ${input.lastOk ? ago(okAge) : "over a day"} (last at ${input.lastOk ? perth(input.lastOk) : "–"}). Clients see old month-to-date figures.${e ? ` Latest error: ${e.outcome === "timeout" ? "run timed out" : errOf(e) ?? "unknown"}.` : ""}` });
  } else if (nFailed >= 3) {
    problems.push({ level: "warn", text: `The last ${nFailed} data refreshes failed (${errOf(sched[0]) ?? sched[0].outcome}). Usually ComAp maintenance; it catches up when ComAp is back.` });
  }

  if (input.mxSyncOn) {
    const m = input.mxLast;
    if (!m || now - Date.parse(m.ran_at) > 26 * H) problems.push({ level: "warn", text: `MaintainX hours sync hasn't run since ${m ? perth(m.ran_at) : "it was set up"}.` });
    else if (m.error) problems.push({ level: "warn", text: `Last MaintainX hours sync failed: ${m.error.slice(0, 160)}` });
  }

  const stale = input.stale.filter((s) => !s.asOf || now - Date.parse(s.asOf) > 3 * H);
  if (stale.length && okAge <= 2 * H)
    problems.push({ level: "warn", text: `No new data from ${stale.map((s) => `${s.name}${s.asOf ? ` (since ${perth(s.asOf)})` : ""}`).join(", ")}. Site communications or ComAp units offline?` });

  return { ok: !problems.some((p) => p.level === "error"), problems, lastOkRefresh: input.lastOk };
}

export async function loadHealth(admin: SupabaseClient, now = Date.now()): Promise<Health> {
  const since = new Date(now - 24 * H).toISOString();
  const [{ data: runs }, { data: okRun }, { count: syncOn }, { data: mx }, { data: latest }] = await Promise.all([
    admin.from("refresh_runs").select("started_at, finished_at, outcome, source, detail").gte("started_at", since).order("started_at", { ascending: false }).limit(120),
    admin.from("refresh_runs").select("finished_at").in("outcome", ["ok", "partial"]).not("finished_at", "is", null).order("finished_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("generators").select("id", { count: "exact", head: true }).eq("maintainx_sync_hours", true).eq("active", true),
    admin.from("maintainx_syncs").select("ran_at, finished_at, error").order("ran_at", { ascending: false }).limit(1).maybeSingle(),
    admin.rpc("latest_station_data"),
  ]);
  return assessHealth({
    now, runs: (runs ?? []) as Run[], lastOk: (okRun?.finished_at as string | undefined) ?? null,
    mxSyncOn: (syncOn ?? 0) > 0, mxLast: (mx as { ran_at: string; finished_at: string | null; error: string | null } | null) ?? null,
    stale: ((latest ?? []) as { name: string; as_of: string | null }[]).map((r) => ({ name: r.name, asOf: r.as_of })),
  });
}
