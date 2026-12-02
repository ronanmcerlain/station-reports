export interface Alarm { reason: string; active: boolean }

/**
 * Parse ComAp's alarm list value. It can arrive as a JSON array, or as JSON objects separated by "; ", e.g.
 * {"active":true,"reason":"Gen Fuel High High",...}; {"active":false,"reason":"low fuel level",...}
 */
export function parseAlarms(raw: unknown): Alarm[] {
  if (raw == null || raw === "" || raw === "[]") return [];
  let items: unknown[] = [];
  if (Array.isArray(raw)) items = raw;
  else if (typeof raw === "string") {
    try {
      const j = JSON.parse(raw);
      items = Array.isArray(j) ? j : [j];
    } catch {
      items = (raw.match(/\{[^{}]*\}/g) ?? []).map((s) => { try { return JSON.parse(s); } catch { return s; } });
      if (!items.length) items = [raw];
    }
  } else items = [raw];
  return items.map((x) => {
    if (typeof x === "string") return { reason: x, active: true };
    const o = x as Record<string, unknown>;
    const reason = String(o.reason ?? o.name ?? o.text ?? "Alarm").trim();
    const active = o.active === true || o.active === "true";
    return { reason, active };
  }).filter((a) => a.reason);
}
