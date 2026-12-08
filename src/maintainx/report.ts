import type { MxWorkOrder } from "./client.ts";

const dmy = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { timeZone: "Australia/Perth", day: "numeric", month: "short" });

/**
 * Section 06 text from work orders completed in the month: preventive → Scheduled maintenance,
 * everything else (reactive, other) → Unplanned maintenance & faults. One line per work order.
 */
export function workOrderSection(done: MxWorkOrder[], genByAsset: Map<number, string>) {
  const line = (w: MxWorkOrder) => `${dmy(w.completedAt!)}: ${genByAsset.get(w.assetId ?? -1) ?? "Station"} – ${w.title.trim()} (WO #${w.sequentialId ?? w.id})`;
  const prev = done.filter((w) => w.type === "PREVENTIVE");
  const other = done.filter((w) => w.type !== "PREVENTIVE");
  return {
    scheduled: prev.length ? { status: "Complete", detail: prev.map(line).join("\n") } : null,
    unplanned: other.length ? { status: "Complete", detail: other.map(line).join("\n") } : null,
    count: done.length,
  };
}

/** Put work-order text into the O&M/HSE rows (keeps any other rows as they are). */
export function applyWorkOrders<T extends { item: string; status: string; detail: string }>(rows: T[], s: ReturnType<typeof workOrderSection>): T[] {
  return rows.map((r) => {
    if (/^scheduled maintenance/i.test(r.item) && s.scheduled) return { ...r, ...s.scheduled };
    if (/^unplanned maintenance/i.test(r.item) && s.unplanned) return { ...r, ...s.unplanned };
    return r;
  });
}
