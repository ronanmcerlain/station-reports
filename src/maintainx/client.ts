/**
 * MaintainX REST API (https://api.getmaintainx.com/v1), bearer API key in MAINTAINX_API_KEY.
 * Used read-only for work orders and meters, and to post engine-hour readings for sets where sync is turned on.
 */
const BASE = "https://api.getmaintainx.com/v1";

export interface MxWorkOrder {
  id: number; sequentialId?: number; assetId: number | null; title: string; description?: string | null;
  status: string; type?: string | null; priority?: string | null; createdAt: string; completedAt?: string | null; updatedAt?: string;
}
export interface MxMeterReading { id: string; meterId: number; value: number; readingDate: string }

export class MaintainxError extends Error {
  constructor(message: string, public status?: number) { super(message); this.name = "MaintainxError"; }
}

export class MaintainxClient {
  constructor(private readonly key: string, private readonly fetchImpl: typeof fetch = fetch) {
    if (!key) throw new MaintainxError("MaintainX isn't connected: add MAINTAINX_API_KEY in Vercel.");
  }

  private async req<T>(path: string, init: RequestInit = {}): Promise<T> {
    for (let attempt = 0; attempt < 4; attempt++) {
      const res = await this.fetchImpl(`${BASE}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${this.key}`, "Content-Type": "application/json", Accept: "application/json", ...(init.headers ?? {}) },
      });
      if (res.ok) return (await res.json()) as T;
      if (res.status === 429 || res.status >= 500) { await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt)); continue; }
      const body = await res.text().catch(() => "");
      throw new MaintainxError(`MaintainX ${init.method ?? "GET"} ${path.split("?")[0]} failed (${res.status}) ${body.slice(0, 200)}`, res.status);
    }
    throw new MaintainxError(`MaintainX ${path.split("?")[0]} kept failing after retries`);
  }

  /** Work orders for the given assets updated since `since`, all pages. */
  async workOrders(assetIds: number[], since: Date): Promise<MxWorkOrder[]> {
    if (!assetIds.length) return [];
    const out: MxWorkOrder[] = [];
    for (let i = 0; i < assetIds.length; i += 40) {
      const ids = assetIds.slice(i, i + 40).map((a) => `assets=${a}`).join("&");
      let cursor: string | null = null;
      for (let page = 0; page < 50; page++) {
        const r: { workOrders: MxWorkOrder[]; nextCursor?: string | null } =
          await this.req(`/workorders?limit=200&${ids}&updatedAt[gte]=${encodeURIComponent(since.toISOString())}${cursor ? `&cursor=${cursor}` : ""}`);
        out.push(...(r.workOrders ?? []));
        cursor = r.nextCursor ?? null;
        if (!cursor) break;
      }
    }
    return out;
  }

  async lastReading(meterId: number): Promise<MxMeterReading | null> {
    const r = await this.req<{ meter: { lastReading?: MxMeterReading | null } }>(`/meters/${meterId}?expand=last_reading`);
    return r.meter?.lastReading ?? null;
  }

  /** Post readings in batches of 100 (a batch counts once against MaintainX's manual-meter limit). */
  async postReadings(readings: { meterId: number; value: number; readingDate: string }[]): Promise<number> {
    let sent = 0;
    for (let i = 0; i < readings.length; i += 100) {
      const batch = readings.slice(i, i + 100);
      await this.req(`/meterreadings`, { method: "POST", body: JSON.stringify(batch) });
      sent += batch.length;
    }
    return sent;
  }
}

export function maintainxFromEnv(): MaintainxClient {
  return new MaintainxClient(process.env.MAINTAINX_API_KEY ?? "");
}

/** Work orders completed in [from, to), by type, as report lines. */
export function completedInPeriod(wos: MxWorkOrder[], from: Date, to: Date) {
  return wos.filter((w) => w.status === "DONE" && w.completedAt && Date.parse(w.completedAt) >= from.getTime() && Date.parse(w.completedAt) < to.getTime())
    .sort((a, b) => Date.parse(a.completedAt!) - Date.parse(b.completedAt!));
}
