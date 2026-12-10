import type { SupabaseClient } from "@supabase/supabase-js";

export type MapState = "online" | "delayed" | "offline";
export interface MapPoint {
  key: string; name: string; client: string; lat: number; lng: number;
  state: MapState; lastAt: string | null; siteKw: number | null;
}

/** Data comes in every 15 minutes, so up to 45 minutes old still counts as live; past 3 hours matches the health warning. */
export const ONLINE_MS = 45 * 60_000;
export const DELAYED_MS = 3 * 60 * 60_000;

export function mapState(lastAt: string | null, now = Date.now()): MapState {
  if (!lastAt) return "offline";
  const age = now - Date.parse(lastAt);
  return age <= ONLINE_MS ? "online" : age <= DELAYED_MS ? "delayed" : "offline";
}

/** Parse "lat, lng" (as copied from Google Maps) or a single decimal number. */
export function parseCoords(text: string): { lat: number; lng: number } | null {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** Stations the caller can see, with location and live status. RLS decides which stations a client gets. */
export async function loadMapData(sb: SupabaseClient): Promise<{ points: MapPoint[]; unplaced: { key: string; name: string }[] }> {
  const [{ data: stations }, { data: status }] = await Promise.all([
    sb.from("stations").select("id, key, name, active, latitude, longitude, clients(name)").order("name"),
    sb.rpc("station_map_status"),
  ]);
  const byId = new Map(((status ?? []) as { station_id: string; last_at: string | null; site_kw: number | string | null }[]).map((s) => [s.station_id, s]));
  const points: MapPoint[] = [], unplaced: { key: string; name: string }[] = [];
  for (const s of stations ?? []) {
    if (!s.active) continue;
    if (s.latitude == null || s.longitude == null) { unplaced.push({ key: s.key, name: s.name }); continue; }
    const st = byId.get(s.id);
    const lastAt = st?.last_at ?? null;
    points.push({
      key: s.key, name: s.name, client: (s.clients as unknown as { name: string } | null)?.name ?? "",
      lat: Number(s.latitude), lng: Number(s.longitude),
      state: mapState(lastAt), lastAt, siteKw: st?.site_kw == null ? null : Number(st.site_kw),
    });
  }
  return { points, unplaced };
}
