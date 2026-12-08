import { supabaseAdmin } from "../../../src/supabase/admin";
import { maintainxFromEnv, type MxMeterReading } from "../../../src/maintainx/client";
import { latestHours } from "../../../src/maintainx/hours";
import { Suspense } from "react";
import { workOrderList, type WoListItem } from "../../../src/maintainx/detail";
import { MaintainxTable, SendNow, type MxRow } from "./table";
import { WorkOrders } from "./work-orders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function Maintainx() {
  const admin = supabaseAdmin();
  const [{ data: gens }, { data: lastSync }] = await Promise.all([
    admin.from("generators").select("id, label, asset, sort, maintainx_asset_id, maintainx_meter_id, maintainx_sync_hours, stations(name)").eq("active", true),
    admin.from("maintainx_syncs").select("ran_at, sent, skipped, error").order("id", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const { hours } = await latestHours(admin);
  let connError: string | null = null;
  const last = new Map<number, MxMeterReading | null>();
  try {
    const mx = maintainxFromEnv();
    const meters = [...new Set((gens ?? []).map((g) => g.maintainx_meter_id).filter(Boolean).map(Number))];
    for (let i = 0; i < meters.length; i += 6)
      await Promise.all(meters.slice(i, i + 6).map(async (m) => last.set(m, await mx.lastReading(m).catch(() => null))));
  } catch (e) { connError = (e as Error).message; }

  const rows: MxRow[] = (gens ?? []).map((g) => {
    const h = hours.get(g.id as string);
    const lr = g.maintainx_meter_id ? last.get(Number(g.maintainx_meter_id)) ?? null : null;
    return {
      id: g.id as string, station: (g.stations as unknown as { name: string } | null)?.name ?? "", label: g.label, asset: g.asset, sort: g.sort,
      assetId: g.maintainx_asset_id ? String(g.maintainx_asset_id) : "", meterId: g.maintainx_meter_id ? String(g.maintainx_meter_id) : "", sync: g.maintainx_sync_hours,
      comap: h?.value ?? null, mx: lr?.value ?? null, mxDate: lr?.readingDate ?? null,
    };
  }).sort((a, b) => a.station.localeCompare(b.station) || a.sort - b.sort);

  return (
    <>
      <div><span className="eyebrow">Silverstone admin</span><h1>MaintainX</h1>
        <p className="muted" style={{ margin: "6px 0 0", maxWidth: "85ch" }}>
          Each generator&apos;s MaintainX asset and hours meter. Completed work orders for linked assets fill report section 06.
          Engine hours are sent daily at 00:20 AWST only for sets with <strong>Sync hours</strong> on, and never lower than MaintainX&apos;s last reading.
          Check a set&apos;s meter (MaintainX vs ComAp) before turning sync on: a big jump can raise overdue PM work orders straight away.
        </p></div>
      {connError && <section className="card"><p style={{ margin: 0, color: "var(--red)" }}>{connError}</p></section>}
      <section className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span className="muted" style={{ fontSize: 12 }}>{lastSync ? `Last hours sync ${new Date(lastSync.ran_at).toLocaleString("en-AU", { timeZone: "Australia/Perth", dateStyle: "medium", timeStyle: "short" })}: ${lastSync.error ? `failed: ${lastSync.error}` : `${lastSync.sent} sent${Array.isArray(lastSync.skipped) && lastSync.skipped.length ? `, ${lastSync.skipped.length} skipped` : ""}`}` : "No hours sync has run yet."}</span>
          <SendNow />
        </div>
        <MaintainxTable rows={rows} />
      </section>
      <section className="card">
        <h2>Work orders &amp; service reports</h2>
        <Suspense fallback={<span className="muted">Loading work orders from MaintainX…</span>}>
          <RecentWorkOrders gens={(gens ?? []).map((g) => ({ assetId: g.maintainx_asset_id as number | null, label: g.label as string, asset: g.asset as string, station: (g.stations as unknown as { name: string } | null)?.name ?? "" }))} />
        </Suspense>
      </section>
    </>
  );
}

async function RecentWorkOrders({ gens }: { gens: { assetId: number | null; label: string; asset: string; station: string }[] }) {
  const genByAsset = new Map<number, { gen: string; station: string }>();
  for (const g of gens) if (g.assetId) genByAsset.set(Number(g.assetId), { gen: `${g.label} (${g.asset})`, station: g.station });
  let items: WoListItem[] = [], error: string | null = null;
  try {
    const mx = maintainxFromEnv();
    const ids = [...genByAsset.keys()];
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [recent, open] = await Promise.all([mx.workOrders(ids, since), mx.workOrders(ids, null, ["OPEN", "IN_PROGRESS", "ON_HOLD"])]);
    items = workOrderList([...recent, ...open], genByAsset);
  } catch (e) { error = (e as Error).message; }
  return <WorkOrders items={items} error={error} />;
}
