/**
 * ComAp WebSupervisor API v1.1 client.
 *
 * Auth flow (ComAp Cloud Identity):
 *   POST {base}/identity/application/authenticate
 *     headers: Comap-Key: <subscription key>
 *     body:    { clientId, secret }
 *   -> { token_type: "Bearer", expires_in: 3599, access_token }
 *
 * Data calls:
 *   GET {base}/v1.1/{loginId}/units/...
 *     headers: Comap-Key, Authorization: Bearer <access_token>
 */

/** Longest wait for one ComAp request, and longest pause between retries. */
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_RETRY_WAIT_MS = 30_000;

export interface ComapConfig {
  /** Subscription key from the WebSupervisor developer portal profile. */
  comapKey: string;
  /** Application registration client ID (ComAp Cloud Identity). */
  clientId: string;
  /** Application secret (valid for 2 years). */
  secret: string;
  /** WebSupervisor user name that owns or can see the units. */
  loginId: string;
  baseUrl?: string;
  /** Days per history request. Long ranges are split into chunks of this size. */
  historyChunkDays?: number;
  fetchImpl?: typeof fetch;
  /** Sleep function, swappable in tests. */
  sleep?: (ms: number) => Promise<void>;
}

export interface Unit { name: string; unitGuid: string; url?: string }

export interface UnitInfo {
  name: string;
  unitGuid: string;
  ownerLoginId?: string;
  applicationType?: string;
  timezone?: string;
  connection?: Record<string, unknown>;
  position?: Record<string, unknown>;
}

export interface Value {
  name: string;
  valueGuid: string;
  value: string;
  unit?: string;
  highLimit?: number;
  lowLimit?: number;
  decimalPlaces?: number;
  timeStamp?: string;
}

export interface HistoryEntry { value: string; validFrom: string; validTo: string }
export interface HistorySeries { name?: string; valueGuid: string; unit?: string; history: HistoryEntry[] }
/** Requests made and rows returned per request, per signal: shows how ComAp pages history. */
export interface HistoryStats { requests: number; pages: Record<string, number[]> }
export interface Comment { id: number; author?: string; date: string; text: string; active?: boolean }

export class ComapError extends Error {
  constructor(message: string, public status?: number, public body?: string) {
    super(message);
    this.name = "ComapError";
  }
}

const DEFAULT_BASE = "https://api.websupervisor.net";

/** ComAp's history endpoint takes dates as MM/DD/YYYY. */
export function formatComapDate(d: Date): string {
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${mm}/${dd}/${d.getUTCFullYear()}`;
}

export class ComapClient {
  private token: string | null = null;
  private tokenExpiresAt = 0;
  private readonly base: string;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly cfg: ComapConfig) {
    for (const k of ["comapKey", "clientId", "secret", "loginId"] as const) {
      if (!cfg[k]) throw new ComapError(`Missing ComAp setting: ${k}`);
    }
    this.base = (cfg.baseUrl ?? DEFAULT_BASE).replace(/\/$/, "");
    this.fetchImpl = cfg.fetchImpl ?? fetch;
    this.sleep = cfg.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  private signingIn: Promise<string> | null = null;

  /** Get a bearer token, reusing the cached one until a minute before it expires. Concurrent callers share one sign-in. */
  async getToken(force = false): Promise<string> {
    if (!force && this.token && Date.now() < this.tokenExpiresAt) return this.token;
    if (this.signingIn) return this.signingIn;
    this.signingIn = this.signIn().finally(() => { this.signingIn = null; });
    return this.signingIn;
  }

  private async signIn(): Promise<string> {
    const res = await this.fetchImpl(`${this.base}/identity/application/authenticate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Comap-Key": this.cfg.comapKey },
      body: JSON.stringify({ clientId: this.cfg.clientId, secret: this.cfg.secret }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new ComapError(
        `ComAp sign-in failed (${res.status}). Check the Comap-Key, client ID and secret.`,
        res.status,
        await safeText(res),
      );
    }
    const json = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!json.access_token) throw new ComapError("ComAp sign-in returned no access token.");
    this.token = json.access_token;
    this.tokenExpiresAt = Date.now() + Math.max(60, (json.expires_in ?? 3599) - 60) * 1000;
    return this.token;
  }

  /** GET with token refresh on 401 and backoff on 429/5xx. */
  private async get<T>(path: string, params: Record<string, string | undefined> = {}): Promise<T> {
    const url = new URL(`${this.base}/v1.1/${encodeURIComponent(this.cfg.loginId)}${path}`);
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") url.searchParams.set(k, v);

    let refreshed = false;
    for (let attempt = 0; attempt < 5; attempt++) {
      const token = await this.getToken();
      let res: Response;
      try {
        res = await this.fetchImpl(url, {
          headers: { "Comap-Key": this.cfg.comapKey, Authorization: `Bearer ${token}`, Accept: "application/json" },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch (e) {
        // Timed out or the connection dropped: back off and try again like a 5xx.
        if (attempt < 4) { await this.sleep(1000 * 2 ** attempt); continue; }
        throw new ComapError(`ComAp GET ${url.pathname} didn't answer (${(e as Error).name === "TimeoutError" ? `no reply in ${REQUEST_TIMEOUT_MS / 1000} s` : (e as Error).message})`);
      }
      if (res.ok) return (await res.json()) as T;
      if (res.status === 401 && !refreshed) {
        refreshed = true;
        await this.getToken(true);
        continue;
      }
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get("retry-after"));
        // Obey Retry-After, but never wait more than 30 s: a run has a fixed time budget.
        await this.sleep(Math.min(MAX_RETRY_WAIT_MS, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt));
        continue;
      }
      throw new ComapError(`ComAp GET ${url.pathname} failed (${res.status})`, res.status, await safeText(res));
    }
    throw new ComapError(`ComAp GET ${url.pathname} kept failing after retries`);
  }

  /** All units. The endpoint returns at most 1,000 per request, so page with `offset`. */
  async units(): Promise<Unit[]> {
    const PAGE = 1000;
    const all: Unit[] = [];
    for (let offset = 0; offset < 100_000; offset += PAGE) {
      const page = (await this.get<{ units: Unit[] }>("/units", offset ? { offset: String(offset) } : {})).units ?? [];
      all.push(...page);
      if (page.length < PAGE) break;
    }
    return all;
  }

  async info(unitGuid: string): Promise<UnitInfo> {
    return this.get<UnitInfo>(`/units/${unitGuid}/info`);
  }

  /** Current values. Without valueGuids, returns every value the unit exposes (useful for discovery). */
  async values(unitGuid: string, valueGuids?: string[]): Promise<Value[]> {
    const r = await this.get<{ values: Value[] }>(`/units/${unitGuid}/values`, {
      valueGuids: valueGuids?.join(","),
    });
    return r.values ?? [];
  }

  async comments(unitGuid: string): Promise<Comment[]> {
    return (await this.get<{ comments: Comment[] }>(`/units/${unitGuid}/comments`)).comments ?? [];
  }

  /**
   * History for [from, to). The range is split into chunks of historyChunkDays and the
   * results are merged per value, with duplicate entries at chunk boundaries removed.
   */
  async history(
    unitGuid: string, from: Date, to: Date, valueGuids: string[],
    opts: { chunkDays?: number; stats?: HistoryStats } = {},
  ): Promise<HistorySeries[]> {
    if (!valueGuids.length) throw new ComapError("history() needs at least one valueGuid");
    const chunkMs = (opts.chunkDays ?? this.cfg.historyChunkDays ?? 7) * 86_400_000;
    const merged = new Map<string, HistorySeries>();
    const stats = opts.stats ?? { requests: 0, pages: {} };
    // One signal per request, paged with `offset` until ComAp returns nothing new.
    // ComAp truncates long replies, and asking for several signals at once returned some only in part.
    for (const guid of valueGuids) {
      const key = guid.toLowerCase();
      const cur: HistorySeries = merged.get(key) ?? { valueGuid: guid, history: [] };
      const seen = new Set<string>();
      stats.pages[guid] = [];
      for (let t = from.getTime(); t < to.getTime(); t += chunkMs) {
        const end = new Date(Math.min(t + chunkMs, to.getTime()));
        let offset = 0;
        for (let page = 0; page < 500; page++) {
          const r = await this.get<{ values: HistorySeries[] }>(`/units/${unitGuid}/history`, {
            from: formatComapDate(new Date(t)),
            to: formatComapDate(end),
            valueGuids: guid,
            offset: offset ? String(offset) : undefined,
          });
          stats.requests++;
          const s = (r.values ?? []).find((v) => v.valueGuid.toLowerCase() === key) ?? r.values?.[0];
          const rows = s?.history ?? [];
          if (s) { cur.name ??= s.name; cur.unit ??= s.unit; }
          let added = 0;
          for (const h of rows) if (!seen.has(h.validFrom)) { seen.add(h.validFrom); cur.history.push(h); added++; }
          stats.pages[guid].push(rows.length);
          if (!rows.length || !added) break; // done, or the API ignored offset
          offset += rows.length;
        }
      }
      cur.history.sort((a, b) => a.validFrom.localeCompare(b.validFrom));
      merged.set(key, cur);
    }
    return [...merged.values()];
  }
}

async function safeText(res: Response): Promise<string> {
  try { return (await res.text()).slice(0, 500); } catch { return ""; }
}

let shared: ComapClient | null = null;

/**
 * Client built from environment variables (COMAP_KEY, COMAP_CLIENT_ID, COMAP_SECRET, COMAP_LOGIN_ID).
 * With the default environment the same client (and so the same ComAp token, valid ~1 hour) is reused
 * across requests in a server instance, instead of signing in to ComAp on every request.
 */
export function clientFromEnv(env: Record<string, string | undefined> = process.env): ComapClient {
  if (env === process.env) return (shared ??= buildClient(env));
  return buildClient(env);
}

function buildClient(env: Record<string, string | undefined>): ComapClient {
  return new ComapClient({
    comapKey: env.COMAP_KEY ?? "",
    clientId: env.COMAP_CLIENT_ID ?? "",
    secret: env.COMAP_SECRET ?? "",
    loginId: env.COMAP_LOGIN_ID ?? "",
    baseUrl: env.COMAP_BASE_URL || undefined,
    historyChunkDays: env.COMAP_HISTORY_CHUNK_DAYS ? Number(env.COMAP_HISTORY_CHUNK_DAYS) : undefined,
  });
}
