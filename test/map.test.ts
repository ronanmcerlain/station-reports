import { describe, expect, it } from "vitest";
import { mapState, parseCoords, ONLINE_MS, DELAYED_MS } from "../src/map/points";

describe("mapState", () => {
  const now = Date.parse("2026-12-10T04:00:00Z");
  const ago = (ms: number) => new Date(now - ms).toISOString();
  it("is online within 45 minutes", () => { expect(mapState(ago(14 * 60_000), now)).toBe("online"); expect(mapState(ago(ONLINE_MS), now)).toBe("online"); });
  it("is delayed up to 3 hours", () => { expect(mapState(ago(ONLINE_MS + 1), now)).toBe("delayed"); expect(mapState(ago(DELAYED_MS), now)).toBe("delayed"); });
  it("is offline after 3 hours or with no data", () => { expect(mapState(ago(DELAYED_MS + 1), now)).toBe("offline"); expect(mapState(null, now)).toBe("offline"); });
});

describe("parseCoords", () => {
  it("reads a Google Maps pair", () => expect(parseCoords("-28.61111, 118.84028")).toEqual({ lat: -28.61111, lng: 118.84028 }));
  it("reads a space-separated pair", () => expect(parseCoords(" -31.32 121.74 ")).toEqual({ lat: -31.32, lng: 121.74 }));
  it("rejects single numbers, out-of-range and text", () => {
    expect(parseCoords("-28.6")).toBeNull();
    expect(parseCoords("-95, 118")).toBeNull();
    expect(parseCoords("28°36′40″S 118°50′25″E")).toBeNull();
  });
});
