/** Load status flag from average % of prime, per the report's key. */
export function loadStatus(pct: number | null | undefined, role = "Duty"): { text: string; cls: "ok" | "warn" | "fail" | "info" } {
  if (/^standby$/i.test(role) && (pct == null || pct < 20)) return { text: "Standby", cls: "info" };
  if (pct == null) return { text: "Not run", cls: "info" };
  if (pct < 20) return { text: "Severely underloaded", cls: "fail" };
  if (pct < 30) return { text: "Underloaded", cls: "warn" };
  if (pct <= 70) return { text: "Normal", cls: "ok" };
  if (pct <= 100) return { text: "High", cls: "warn" };
  return { text: "Overloaded", cls: "fail" };
}
