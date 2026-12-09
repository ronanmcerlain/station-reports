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
export interface MxAttachment { id: number; fileName?: string; url: string; mimeType?: string }
export interface MxField {
  id: number; parentId: number | null; type: string; label: string; description?: string | null;
  value?: { text?: string | null; attachments?: MxAttachment[] } | null;
  meter?: { id: number; name: string; unit?: string | null } | null;
}
export interface MxWorkOrderFull extends MxWorkOrder {
  completerId?: number | null; assigneeIds?: number[]; categories?: string[]; dueDate?: string | null;
  attachments?: MxAttachment[]; procedure?: { title?: string; fields?: MxField[] } | null;
  parts?: { id: number; name: string; quantityUsed?: number | null }[];
  asset?: { id: number; name: string } | null; location?: { id: number; name: string } | null;
}
let userCache: { at: number; names: Map<number, string> } | null = null;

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
      // Retry rate limits always; retry server errors only for reads. A POST that failed with 5xx may still have
      // been saved, and sending it again would add a duplicate meter reading.
      const write = (init.method ?? "GET") !== "GET";
      if (res.status === 429 || (res.status >= 500 && !write)) { await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt)); continue; }
      const body = await res.text().catch(() => "");
      throw new MaintainxError(`MaintainX ${init.method ?? "GET"} ${path.split("?")[0]} failed (${res.status}) ${body.slice(0, 200)}`, res.status);
    }
    throw new MaintainxError(`MaintainX ${path.split("?")[0]} kept failing after retries`);
  }

  /** Work orders for the given assets updated since `since` (or, with `statuses`, in those statuses), all pages. */
  async workOrders(assetIds: number[], since: Date | null, statuses?: string[]): Promise<MxWorkOrder[]> {
    if (!assetIds.length) return [];
    const out: MxWorkOrder[] = [];
    const filter = [
      since ? `updatedAt[gte]=${encodeURIComponent(since.toISOString())}` : "",
      ...(statuses ?? []).map((s) => `statuses=${encodeURIComponent(s)}`),
    ].filter(Boolean).join("&");
    for (let i = 0; i < assetIds.length; i += 40) {
      const ids = assetIds.slice(i, i + 40).map((a) => `assets=${a}`).join("&");
      let cursor: string | null = null;
      for (let page = 0; page < 50; page++) {
        const r: { workOrders: MxWorkOrder[]; nextCursor?: string | null } =
          await this.req(`/workorders?limit=200&${ids}${filter ? `&${filter}` : ""}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
        out.push(...(r.workOrders ?? []));
        cursor = r.nextCursor ?? null;
        if (!cursor) break;
      }
    }
    return out;
  }

  /** One work order with its procedure answers, parts and asset. */
  async workOrder(id: number): Promise<MxWorkOrderFull> {
    const r = await this.req<{ workOrder: MxWorkOrderFull }>(`/workorders/${id}?expand=parts&expand=asset&expand=location`);
    return r.workOrder;
  }

  async comments(id: number): Promise<{ content?: string; createdAt: string; authorId?: number; author?: { id: number } }[]> {
    const r = await this.req<{ comments: { content?: string; createdAt: string; authorId?: number; author?: { id: number } }[] }>(`/workorders/${id}/comments`);
    return r.comments ?? [];
  }

  /** Every user's name by ID (cached for 10 minutes per server instance). */
  async userNames(): Promise<Map<number, string>> {
    if (userCache && userCache.at > Date.now() - 600_000) return userCache.names;
    const names = new Map<number, string>();
    let cursor: string | null = null;
    for (let page = 0; page < 20; page++) {
      const r: { users: { id: number; firstName?: string; lastName?: string }[]; nextCursor?: string | null } =
        await this.req(`/users?limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      for (const u of r.users ?? []) names.set(u.id, [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || `User ${u.id}`);
      cursor = r.nextCursor ?? null;
      if (!cursor) break;
    }
    userCache = { at: Date.now(), names };
    return names;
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
