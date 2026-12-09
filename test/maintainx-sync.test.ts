import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { syncHours } from "../src/maintainx/hours.ts";
import { MaintainxClient } from "../src/maintainx/client.ts";

/** Minimal stand-in for the Supabase query builder: every chain resolves to the table's rows. */
function fakeAdmin(tables: Record<string, unknown[]>) {
  return {
    from(t: string) {
      const q = { select: () => q, eq: () => q, in: () => q, order: () => q, limit: () => q,
        then: (res: (v: { data: unknown[] }) => unknown) => Promise.resolve({ data: tables[t] ?? [] }).then(res) };
      return q;
    },
  } as never;
}

const hours = (v: number) => Array.from({ length: 25 }, (_, h) => (h <= 10 ? v : null));
const admin = fakeAdmin({
  generators: [
    { id: "g1", label: "G1", station_id: "s", maintainx_meter_id: 1, maintainx_sync_hours: true, active: true },
    { id: "g2", label: "G2", station_id: "s", maintainx_meter_id: 2, maintainx_sync_hours: true, active: true },
    { id: "g3", label: "G3", station_id: "s", maintainx_meter_id: 3, maintainx_sync_hours: true, active: true },
  ],
  station_days: [{ day: "2026-12-08", as_of: "2026-12-08T12:00:00Z", gens: { G1: { hours: hours(1986) }, G2: { hours: hours(500) }, G3: { hours: hours(700) } } }],
});

function mx(handler: (url: string, init: RequestInit) => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return handler(url, init); }) as unknown as typeof fetch;
  return { client: new MaintainxClient("k", f), calls };
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

describe("MaintainX hours sync safety", () => {
  it("skips a set when MaintainX's last reading can't be read, instead of sending blind", async () => {
    const { client, calls } = mx((url, init) => {
      if (url.includes("/meters/1")) return json({ error: "nope" }, 403);
      if (url.includes("/meters/2")) return json({ meter: { lastReading: { value: 600 } } });     // above ComAp: skip
      if (url.includes("/meters/3")) return json({ meter: { lastReading: { value: 650 } } });     // below: send
      if (init.method === "POST") return json({});
      return json({}, 404);
    });
    const r = await syncHours(admin, client);
    expect(r.sent).toBe(1);
    expect(r.skipped.map((s) => s.generator)).toEqual(["g1", "g2"]);
    expect(r.skipped[0].reason).toMatch(/couldn't read/);
    const post = calls.filter((c) => c.init.method === "POST");
    expect(JSON.parse(String(post[0].init.body))).toEqual([expect.objectContaining({ meterId: 3, value: 700 })]);
  });

  it("does not resend a reading after a server error on POST (it may already be saved)", async () => {
    let posts = 0;
    const { client } = mx((_url, init) => { if (init.method === "POST") { posts++; return json({ error: "boom" }, 502); } return json({}); });
    await expect(client.postReadings([{ meterId: 3, value: 700, readingDate: "2026-12-08T00:00:00Z" }])).rejects.toThrow(/502/);
    expect(posts).toBe(1);
  });
});
