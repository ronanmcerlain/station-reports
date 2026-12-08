import type { MxField, MxWorkOrder, MxWorkOrderFull } from "./client.ts";

/** MaintainX web app link for a work order. */
export const mxWorkOrderUrl = (id: number) => `https://app.getmaintainx.com/workorders/${id}`;

export const STATUS_LABEL: Record<string, string> = { OPEN: "Open", IN_PROGRESS: "In progress", ON_HOLD: "On hold", DONE: "Done" };
export const TYPE_LABEL: Record<string, string> = { PREVENTIVE: "Preventive", REACTIVE: "Reactive", OTHER: "Other" };

export interface WoListItem {
  id: number; number: number | null; title: string; status: string; type: string | null;
  assetId: number | null; gen: string; station: string; createdAt: string; completedAt: string | null; updatedAt: string | null;
}

export interface WoAnswer {
  label: string; type: string; answer: string;
  /** Set when a meter field's label and its linked meter's unit disagree (e.g. "Kilowatt" field writing to an Hours meter). */
  meterWarning?: string | null; meter?: string | null;
}
export interface WoSection { heading: string | null; answers: WoAnswer[] }
/** Brief description of the works: check results, readings and the technician's notes (no photos). */
export interface WoSummary {
  checks: number; failed: string[]; readings: { label: string; value: string }[]; notes: { label: string; text: string }[];
  meterWarnings: { label: string; meter: string | null; warning: string }[];
}
export interface WoDetail {
  id: number; number: number | null; title: string; status: string; type: string | null; url: string;
  asset: string | null; location: string | null; description: string | null; categories: string[];
  createdAt: string; completedAt: string | null; dueDate: string | null;
  completedBy: string | null; assignees: string[];
  procedure: string | null; summary: WoSummary;
  parts: { name: string; qty: number | null }[];
  comments: { by: string | null; at: string; text: string }[];
}

function answerText(f: MxField): string {
  const t = f.value?.text;
  if (t == null || t === "") return "";
  if (f.type === "CHECKLIST" || f.type === "MULTIPLE_CHOICE") {
    try { const v = JSON.parse(t); if (Array.isArray(v)) return v.join(", "); } catch { /* plain text */ }
  }
  return String(t);
}

/** Flags a meter field whose label suggests one unit but whose linked meter uses another. */
export function meterMismatch(label: string, unit?: string | null): string | null {
  if (!unit) return null;
  const l = label.toLowerCase(), u = unit.toLowerCase();
  const saysKw = /kilowatt|\bkwh?\b|energy/.test(l), saysHours = /\bhour|\bhrs?\b|run ?time/.test(l);
  const isHours = /hour|hr/.test(u), isKw = /kw|kilowatt/.test(u);
  if (saysKw && isHours) return `This field is linked to an Hours meter, so kWh readings land in the hours meter.`;
  if (saysHours && isKw) return `This field is linked to a kWh meter, so hour readings land in the kWh meter.`;
  return null;
}

/** Group procedure fields under their headings, in order, keeping only answered or photographed fields. */
export function procedureSections(fields: MxField[]): WoSection[] {
  const sections: WoSection[] = [];
  const byHeading = new Map<number, WoSection>();
  for (const f of fields) {
    if (f.type === "HEADING") { const s = { heading: f.label.trim(), answers: [] }; byHeading.set(f.id, s); sections.push(s); continue; }
    if (f.type === "UNSUPPORTED" || f.type === "SIGNATURE" || f.type === "FILE") continue;
    const answer = answerText(f);
    if (!answer) continue;
    const a: WoAnswer = {
      label: f.label.trim(), type: f.type, answer,
      meter: f.meter ? `${f.meter.name}${f.meter.unit ? ` (${f.meter.unit})` : ""}` : null,
      meterWarning: f.type === "METER" ? meterMismatch(f.label, f.meter?.unit) : null,
    };
    const parent = f.parentId != null ? byHeading.get(f.parentId) : undefined;
    if (parent) { parent.answers.push(a); continue; }
    // Top-level field: join the previous untitled group, or start one at this point.
    const last = sections[sections.length - 1];
    if (last && last.heading == null) last.answers.push(a); else sections.push({ heading: null, answers: [a] });
  }
  return sections.filter((s) => s.answers.length);
}

const NIL = /^(nil|none|n\/?a|no|-|–|\.)$/i;
export function summarise(sections: WoSection[]): WoSummary {
  const all = sections.flatMap((x) => x.answers);
  const checks = all.filter((a) => a.type === "INSPECTION_CHECK" || a.type === "YES_NO_NA");
  return {
    checks: checks.length,
    failed: checks.filter((a) => /^(fail|flag|no)$/i.test(a.answer)).map((a) => a.label),
    readings: all.filter((a) => (a.type === "METER" || a.type === "NUMBER" || a.type === "CHECKLIST" || a.type === "MULTIPLE_CHOICE" || (a.type === "TEXT" && /reading|load|hours?\b|pressure|temp|level/i.test(a.label))) && a.answer)
      .map((a) => ({ label: a.label.replace(/[:.]$/, ""), value: a.answer })),
    notes: all.filter((a) => a.type === "TEXT" && /recommend|comment|note|finding|fault|issue|defect|work (done|completed)|summary/i.test(a.label) && a.answer && !NIL.test(a.answer.trim()))
      .map((a) => ({ label: a.label.replace(/[:.]$/, ""), text: a.answer })),
    meterWarnings: all.filter((a) => a.meterWarning).map((a) => ({ label: a.label, meter: a.meter ?? null, warning: a.meterWarning! })),
  };
}

export function toDetail(w: MxWorkOrderFull, names: Map<number, string>, comments: { content?: string; createdAt: string; authorId?: number; author?: { id: number } }[] = []): WoDetail {
  const name = (id?: number | null) => (id == null ? null : names.get(id) ?? `User ${id}`);
  return {
    id: w.id, number: w.sequentialId ?? null, title: w.title, status: w.status, type: w.type ?? null, url: mxWorkOrderUrl(w.id),
    asset: w.asset?.name ?? null, location: w.location?.name ?? null,
    description: w.description?.trim() || null, categories: w.categories ?? [],
    createdAt: w.createdAt, completedAt: w.completedAt ?? null, dueDate: w.dueDate ?? null,
    completedBy: name(w.completerId), assignees: (w.assigneeIds ?? []).map((i) => name(i)!),
    procedure: w.procedure?.title ?? null, summary: summarise(procedureSections(w.procedure?.fields ?? [])),
    parts: (w.parts ?? []).map((p) => ({ name: p.name, qty: p.quantityUsed ?? null })),
    comments: comments.filter((c) => c.content?.trim()).map((c) => ({ by: name(c.authorId ?? c.author?.id), at: c.createdAt, text: c.content!.trim() })),
  };
}

/** Merge recent and open work orders (deduplicated), newest activity first, labelled with station and generator. */
export function workOrderList(wos: MxWorkOrder[], genByAsset: Map<number, { gen: string; station: string }>): WoListItem[] {
  const seen = new Map<number, MxWorkOrder>();
  for (const w of wos) seen.set(w.id, w);
  return [...seen.values()].map((w) => {
    const g = w.assetId != null ? genByAsset.get(w.assetId) : undefined;
    return {
      id: w.id, number: w.sequentialId ?? null, title: w.title, status: w.status, type: w.type ?? null, assetId: w.assetId,
      gen: g?.gen ?? "", station: g?.station ?? "", createdAt: w.createdAt, completedAt: w.completedAt ?? null, updatedAt: w.updatedAt ?? null,
    };
  }).sort((a, b) => Date.parse(b.completedAt ?? b.updatedAt ?? b.createdAt) - Date.parse(a.completedAt ?? a.updatedAt ?? a.createdAt));
}
