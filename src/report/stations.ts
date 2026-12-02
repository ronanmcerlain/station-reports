/**
 * Station set-up. Temporary home until the database exists; then this moves to Supabase
 * and Silverstone edits it in the admin pages.
 */
export interface GenConfig {
  id: string; // label in the report, e.g. "G1"
  asset: string; // asset ID shown in the report
  unitName: string; // exact ComAp unit name
  kva: number;
  role: "Duty" | "Standby" | "Duty / standby" | "Standby / duty";
  fuelFactor?: number; // meter correction, e.g. 5 for Rosemont
  model?: string;
}

export interface StationConfig {
  key: string;
  name: string;
  client: string;
  docPrefix: string; // e.g. EN1070
  primeFactor: number; // kW per kVA for prime rating (0.8)
  benchmark: { pointPct: number; kwhPerL: number };
  gens: GenConfig[];
}

export const STATIONS: Record<string, StationConfig> = {
  gw: {
    key: "gw",
    name: "Garden Well",
    client: "Regis Resources Ltd",
    docPrefix: "EN1070",
    primeFactor: 0.8,
    benchmark: { pointPct: 50, kwhPerL: 4.14 },
    gens: [
      { id: "G1", asset: "GE153", unitName: "Garden Well G1 - GE153", kva: 1278, role: "Duty", model: "Himoinsa HRYW-1275 D5/6" },
      { id: "G3", asset: "GE154", unitName: "Garden Well G3 - GE154", kva: 1278, role: "Duty", model: "Himoinsa HRYW-1275 D5/6" },
      { id: "G4", asset: "GE112", unitName: "Garden Well G4 - GE112", kva: 1278, role: "Duty / standby", model: "Himoinsa HRYW-1275 D5/6" },
      { id: "G5", asset: "GE155", unitName: "Garden Well G5 - GE155", kva: 1278, role: "Standby / duty", model: "Himoinsa HRYW-1275 D5/6" },
    ],
  },
  pp: {
    key: "pp",
    name: "Paste Plant",
    client: "Regis Resources Ltd",
    docPrefix: "EN1094",
    primeFactor: 0.8,
    benchmark: { pointPct: 50, kwhPerL: 4.31 },
    gens: [
      { id: "G1", asset: "GEN_01", unitName: "GEN_01 - Paste Plant", kva: 505, role: "Standby", model: "Himoinsa HSW-500 T5" },
      { id: "G2", asset: "GEN_02", unitName: "GEN_02 - Paste Plant", kva: 505, role: "Duty", model: "Himoinsa HSW-500 T5" },
      { id: "G3", asset: "GEN_03", unitName: "GEN_03 - Paste Plant", kva: 505, role: "Duty", model: "Himoinsa HSW-500 T5" },
    ],
  },
};

/** Figures from the issued October 2026 PDFs, for checking the import. */
export const OCT_2026_EXPECTED: Record<string, { fleet: Record<string, number>; gens: Record<string, Record<string, number>> }> = {
  gw: {
    fleet: { kwh: 1173174, runHours: 2224.3, fuelL: 294672, avgSiteKw: 1576, peakSiteKw: 2321, p95SiteKw: 1866, utilPct: 74.7, kwhPerL: 3.98 },
    gens: {
      G1: { runHours: 740.1, kwh: 391145, fuelL: 95952, avgKw: 529, maxKw: 771, minKw: 49 },
      G3: { runHours: 742.1, kwh: 391743, fuelL: 102727, avgKw: 528, maxKw: 878, minKw: 50 },
      G4: { runHours: 482.2, kwh: 257094, fuelL: 63367, avgKw: 533, maxKw: 787, minKw: 50 },
      G5: { runHours: 259.9, kwh: 133192, fuelL: 32626, avgKw: 512, maxKw: 834, minKw: 411 },
    },
  },
  pp: {
    fleet: { kwh: 31069, runHours: 313.9, fuelL: 8240, avgSiteKw: 103, peakSiteKw: 229, p95SiteKw: 108, utilPct: 14.1, kwhPerL: 3.77, opHours: 302 },
    gens: {
      G1: { runHours: 1.6, kwh: 62, fuelL: 24, avgKw: 39, maxKw: 199 },
      G2: { runHours: 133.7, kwh: 13569, fuelL: 3617, avgKw: 101, maxKw: 150, minKw: 73 },
      G3: { runHours: 178.6, kwh: 17438, fuelL: 4600, avgKw: 98, maxKw: 200, minKw: 99 },
    },
  },
};
