import { describe, it, expect } from "vitest";
import { parseAlarms } from "../src/report/alarms.ts";

describe("parseAlarms", () => {
  it("parses ComAp's '; '-separated objects", () => {
    const raw = '{"active":false,"confirmed":false,"protection":1,"prefix":"Wrn","reason":"low fuel level","faultCode":"0","occurred":"1","colorMode":"InactiveProtectionLevel1"}; {"active":true,"confirmed":true,"protection":1,"prefix":"Wrn","reason":"Gen Fuel High High","faultCode":"836","occurred":"1","colorMode":"ActiveProtectionLevel1"}';
    expect(parseAlarms(raw)).toEqual([{ reason: "low fuel level", active: false }, { reason: "Gen Fuel High High", active: true }]);
  });
  it("handles JSON arrays and empty values", () => {
    expect(parseAlarms('[{"active":true,"reason":"Overload"}]')).toEqual([{ reason: "Overload", active: true }]);
    expect(parseAlarms("[]")).toEqual([]);
    expect(parseAlarms("")).toEqual([]);
    expect(parseAlarms(null)).toEqual([]);
  });
});
