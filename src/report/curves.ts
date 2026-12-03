import type { SupabaseClient } from "@supabase/supabase-js";
import type { FuelPoint } from "./calc.ts";

/** Fuel curves by generator model, for sets whose fuel is estimated from load. */
export async function loadCurves(sb: SupabaseClient, models: (string | null)[]): Promise<Map<string, FuelPoint[]>> {
  const want = [...new Set(models.filter((m): m is string => !!m))];
  if (!want.length) return new Map();
  const { data } = await sb.from("fuel_curves").select("model, points").in("model", want);
  return new Map((data ?? []).map((r) => [r.model as string, r.points as FuelPoint[]]));
}
