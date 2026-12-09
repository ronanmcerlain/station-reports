import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { assessHealth } from "../src/report/health.ts";

const now = Date.parse("2026-12-09T13:00:00Z");
const min = (m: number) => new Date(now - m * 60_000).toISOString();
const run = (m: number, outcome: string, detail: unknown = null) => ({ started_at: min(m), finished_at: min(m - 1), outcome, source: "schedule", detail });
const base = { now, mxSyncOn: false, mxLast: null, stale: [] };

describe("health check", () => {
  it("is healthy when refreshes succeed", () => {
    const h = assessHealth({ ...base, runs: [run(5, "ok"), run(20, "ok")], lastOk: min(4) });
    expect(h).toMatchObject({ ok: true, problems: [] });
  });

  it("warns after 3 failures in a row while data is still recent (e.g. ComAp maintenance)", () => {
    const err = { error: "ComAp GET /v1.1/x/units kept failing after retries" };
    const h = assessHealth({ ...base, runs: [run(5, "failed", err), run(20, "failed", err), run(35, "failed", err), run(50, "ok")], lastOk: min(49) });
    expect(h.ok).toBe(true);
    expect(h.problems[0]).toMatchObject({ level: "warn" });
    expect(h.problems[0].text).toMatch(/last 3 data refreshes failed.*units kept failing/);
  });

  it("raises a problem when nothing has refreshed for over 2 hours", () => {
    const h = assessHealth({ ...base, runs: [run(5, "timeout"), run(20, "failed", { error: "boom" })], lastOk: min(200) });
    expect(h.ok).toBe(false);
    expect(h.problems[0].text).toMatch(/No successful data refresh for 3 h.*run timed out/);
  });

  it("raises a problem when the schedule itself has stopped", () => {
    const h = assessHealth({ ...base, runs: [run(90, "ok")], lastOk: min(89) });
    expect(h.ok).toBe(false);
    expect(h.problems[0].text).toMatch(/hasn't started since/);
  });

  it("checks the MaintainX sync only when a set has it turned on", () => {
    const runs = [run(5, "ok")];
    expect(assessHealth({ ...base, runs, lastOk: min(4), mxSyncOn: false, mxLast: null }).problems).toEqual([]);
    const late = assessHealth({ ...base, runs, lastOk: min(4), mxSyncOn: true, mxLast: { ran_at: min(30 * 60), finished_at: min(30 * 60), error: null } });
    expect(late.problems[0].text).toMatch(/hasn't run since/);
    const failed = assessHealth({ ...base, runs, lastOk: min(4), mxSyncOn: true, mxLast: { ran_at: min(60), finished_at: min(59), error: "401" } });
    expect(failed.problems[0].text).toMatch(/failed: 401/);
  });

  it("names stations whose data has stopped arriving", () => {
    const h = assessHealth({ ...base, runs: [run(5, "ok")], lastOk: min(4), stale: [{ name: "Box Cut", asOf: min(300) }, { name: "Garden Well", asOf: min(10) }] });
    expect(h.problems).toHaveLength(1);
    expect(h.problems[0].text).toMatch(/Box Cut/);
    expect(h.problems[0].text).not.toMatch(/Garden Well/);
  });
});
