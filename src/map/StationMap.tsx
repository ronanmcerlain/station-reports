"use client";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import type { MapPoint, MapState } from "./points";

const COLOUR: Record<MapState, string> = { online: "#2E7D32", delayed: "#B7770B", offline: "#8A8D8F" };
const LABEL: Record<MapState, string> = { online: "Online", delayed: "Data delayed", offline: "No recent data" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const time = (iso: string) => new Date(iso).toLocaleString("en-AU", { timeZone: "Australia/Perth", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function stationHtml(p: MapPoint, showClient: boolean) {
  const kw = p.state !== "offline" && p.siteKw != null ? `<div>Site load <b>${Math.round(p.siteKw).toLocaleString("en-AU")} kW</b></div>` : "";
  const when = p.lastAt ? `<div class="map-muted">Last data ${esc(time(p.lastAt))} AWST</div>` : `<div class="map-muted">No data in the last 3 days</div>`;
  return `<div class="map-st"><b>${esc(p.name)} Power Station</b>${showClient && p.client ? `<div class="map-muted">${esc(p.client)}</div>` : ""}`
    + `<div><span class="map-dot" style="background:${COLOUR[p.state]}"></span>${LABEL[p.state]}</div>${kw}${when}`
    + `<a href="/station/${encodeURIComponent(p.key)}">Month to date →</a></div>`;
}

/** Stations on a map; stations at the same coordinates share one pin. */
export function StationMap({ points, showClient = true, height = 420 }: { points: MapPoint[]; showClient?: boolean; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let map: import("leaflet").Map | null = null, cancelled = false;
    import("leaflet").then((L) => {
      if (cancelled || !el.current) return;
      const street = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap contributors" });
      const satellite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics" });
      map = L.map(el.current, { layers: [street], scrollWheelZoom: false });
      L.control.layers({ Map: street, Satellite: satellite }, undefined, { position: "topright" }).addTo(map);

      const groups = new Map<string, MapPoint[]>();
      for (const p of points) { const k = `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`; groups.set(k, [...(groups.get(k) ?? []), p]); }
      const rank: Record<MapState, number> = { online: 0, delayed: 1, offline: 2 };
      for (const g of groups.values()) {
        // A shared pin shows the worst state so a quiet station isn't hidden behind a live one.
        const worst = g.reduce((a, p) => (rank[p.state] > rank[a] ? p.state : a), "online" as MapState);
        L.circleMarker([g[0].lat, g[0].lng], { radius: g.length > 1 ? 10 : 8, color: "#FFFFFF", weight: 2, fillColor: COLOUR[worst], fillOpacity: 0.95 })
          .bindTooltip(g.map((p) => esc(p.name)).join(", "), { direction: "top", offset: [0, -8] })
          .bindPopup(g.map((p) => stationHtml(p, showClient)).join('<hr class="map-hr">'), { maxWidth: 280 })
          .addTo(map);
      }
      if (points.length) map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])), { padding: [40, 40], maxZoom: 9 });
      else map.setView([-26, 122], 5);
    });
    return () => { cancelled = true; map?.remove(); };
  }, [points, showClient]);

  return (
    <>
      <div ref={el} className="station-map" style={{ height }} role="region" aria-label="Map of power stations" />
      <div className="row" style={{ gap: 14, fontSize: 12, marginTop: 8 }}>
        {(Object.keys(LABEL) as MapState[]).map((s) => <span key={s} className="muted"><span className="map-dot" style={{ background: COLOUR[s] }} />{LABEL[s]}</span>)}
        <span className="muted">· Locations are approximate</span>
      </div>
    </>
  );
}
