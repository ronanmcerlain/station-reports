import { describe, it, expect } from "vitest";
import { ComapClient, formatComapDate } from "../src/comap/client.ts";

type Call = { url: string; init?: RequestInit };

function mockFetch(handler: (url: URL, init: RequestInit | undefined, n: number) => Response) {
  const calls: Call[] = [];
  const f = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url: url.toString(), init });
    return handler(url, init, calls.length);
  }) as unknown as typeof fetch;
  return { f, calls };
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const cfg = { comapKey: "KEY", clientId: "CID", secret: "SEC", loginId: "silverstone", sleep: async () => {} };

describe("ComapClient", () => {
  it("authenticates with Comap-Key and body credentials, then calls units with bearer token", async () => {
    const { f, calls } = mockFetch((url) =>
      url.pathname.endsWith("/authenticate") ? json({ access_token: "T1", expires_in: 3599 }) : json({ units: [{ name: "GEN_01", unitGuid: "g1" }] }),
    );
    const c = new ComapClient({ ...cfg, fetchImpl: f });
    const units = await c.units();
    expect(units).toEqual([{ name: "GEN_01", unitGuid: "g1" }]);
    expect(calls[0].url).toBe("https://api.websupervisor.net/identity/application/authenticate");
    expect((calls[0].init!.headers as Record<string, string>)["Comap-Key"]).toBe("KEY");
    expect(JSON.parse(String(calls[0].init!.body))).toEqual({ clientId: "CID", secret: "SEC" });
    expect(calls[1].url).toBe("https://api.websupervisor.net/v1.1/silverstone/units");
    expect((calls[1].init!.headers as Record<string, string>).Authorization).toBe("Bearer T1");
  });

  it("reuses the token, and refreshes once on 401", async () => {
    let tokens = 0;
    const { f, calls } = mockFetch((url, _i, n) => {
      if (url.pathname.endsWith("/authenticate")) return json({ access_token: `T${++tokens}`, expires_in: 3599 });
      if (n === 3) return json({}, 401);
      return json({ units: [] });
    });
    const c = new ComapClient({ ...cfg, fetchImpl: f });
    await c.units(); // auth + units
    await c.units(); // 401 -> re-auth -> units
    expect(tokens).toBe(2);
    expect(calls.filter((x) => x.url.includes("/units")).length).toBe(3);
  });

  it("shares one sign-in between concurrent requests", async () => {
    let auths = 0;
    const { f } = mockFetch((url) => url.pathname.endsWith("/authenticate") ? (auths++, json({ access_token: "T", expires_in: 3599 })) : json({ units: [] }));
    const c = new ComapClient({ ...cfg, fetchImpl: f });
    await Promise.all([c.units(), c.units(), c.units(), c.values("u")]);
    expect(auths).toBe(1);
  });

  it("retries on 429 then succeeds", async () => {
    const { f } = mockFetch((url, _i, n) =>
      url.pathname.endsWith("/authenticate") ? json({ access_token: "T" }) : n === 2 ? json({}, 429) : json({ units: [{ name: "a", unitGuid: "b" }] }),
    );
    const c = new ComapClient({ ...cfg, fetchImpl: f });
    expect((await c.units()).length).toBe(1);
  });

  it("splits history into chunks with MM/DD/YYYY dates and merges without duplicates", async () => {
    const { f, calls } = mockFetch((url) => {
      if (url.pathname.endsWith("/authenticate")) return json({ access_token: "T" });
      const from = url.searchParams.get("from");
      const h = from === "10/01/2026"
        ? [{ value: "100", validFrom: "2026-10-01T00:00:00", validTo: "2026-10-01T00:01:00" }, { value: "101", validFrom: "2026-10-08T00:00:00", validTo: "2026-10-08T00:01:00" }]
        : [{ value: "101", validFrom: "2026-10-08T00:00:00", validTo: "2026-10-08T00:01:00" }, { value: "102", validFrom: "2026-10-09T00:00:00", validTo: "2026-10-09T00:01:00" }];
      return json({ values: [{ valueGuid: "P", name: "Act power", history: h }] });
    });
    const c = new ComapClient({ ...cfg, fetchImpl: f, historyChunkDays: 7 });
    const r = await c.history("u1", new Date(Date.UTC(2026, 9, 1)), new Date(Date.UTC(2026, 9, 15)), ["P"]);
    const hist = calls.filter((x) => x.url.includes("/history")).map((x) => new URL(x.url));
    const firstPages = hist.filter((u) => !u.searchParams.get("offset"));
    expect(firstPages.map((u) => [u.searchParams.get("from"), u.searchParams.get("to")])).toEqual([["10/01/2026", "10/08/2026"], ["10/08/2026", "10/15/2026"]]);
    expect(hist[0].searchParams.get("valueGuids")).toBe("P");
    expect(r[0].history.map((h) => h.value)).toEqual(["100", "101", "102"]);
  });

  it("pages through units 1,000 at a time using offset", async () => {
    const { f, calls } = mockFetch((url) => {
      if (url.pathname.endsWith("/authenticate")) return json({ access_token: "T" });
      const off = Number(url.searchParams.get("offset") ?? 0);
      const n = off === 0 ? 1000 : 5;
      return json({ units: Array.from({ length: n }, (_, i) => ({ name: `u${off + i}`, unitGuid: `g${off + i}` })) });
    });
    const c = new ComapClient({ ...cfg, fetchImpl: f });
    const units = await c.units();
    expect(units.length).toBe(1005);
    const offs = calls.filter((x) => x.url.includes("/units")).map((x) => new URL(x.url).searchParams.get("offset"));
    expect(offs).toEqual([null, "1000"]);
  });

  it("pages history with offset, one signal per request, and records stats", async () => {
    const all = Array.from({ length: 5 }, (_, i) => ({ value: String(i), validFrom: `2026-10-01T00:0${i}:00Z`, validTo: `2026-10-01T00:0${i + 1}:00Z` }));
    const { f, calls } = mockFetch((url) => {
      if (url.pathname.endsWith("/authenticate")) return json({ access_token: "T" });
      const off = Number(url.searchParams.get("offset") ?? 0);
      const g = url.searchParams.get("valueGuids")!;
      return json({ values: [{ valueGuid: g, history: all.slice(off, off + 2) }] });
    });
    const c = new ComapClient({ ...cfg, fetchImpl: f });
    const stats = { requests: 0, pages: {} as Record<string, number[]> };
    const r = await c.history("u", new Date(Date.UTC(2026, 9, 1)), new Date(Date.UTC(2026, 9, 2)), ["A", "B"], { chunkDays: 1, stats });
    expect(r.map((s) => s.history.length)).toEqual([5, 5]);
    expect(stats.pages).toEqual({ A: [2, 2, 1, 0], B: [2, 2, 1, 0] });
    expect(calls.filter((x) => x.url.includes("/history")).every((x) => !new URL(x.url).searchParams.get("valueGuids")!.includes(","))).toBe(true);
  });

  it("gives a clear error when sign-in fails", async () => {
    const { f } = mockFetch(() => json({ error: "bad" }, 401));
    const c = new ComapClient({ ...cfg, fetchImpl: f });
    await expect(c.units()).rejects.toThrow(/sign-in failed \(401\)/);
  });

  it("formats dates for the history endpoint", () => {
    expect(formatComapDate(new Date(Date.UTC(2026, 0, 5)))).toBe("01/05/2026");
  });
});
