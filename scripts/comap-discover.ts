/**
 * Command-line version of the ComAp connection test (the same check as /admin/comap).
 *
 *   npm run comap:discover                  # first 3 units
 *   npm run comap:discover -- --all
 *   npm run comap:discover -- --unit GEN_02
 *
 * Reads .env.local and writes out/comap-discovery-<timestamp>.json (no credentials in it).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { clientFromEnv, ComapError } from "../src/comap/client.ts";
import { discover } from "../src/comap/discover.ts";

async function main() {
  const args = process.argv.slice(2);
  const unitFilter = args.includes("--unit") ? args[args.indexOf("--unit") + 1] : undefined;
  const result = await discover(clientFromEnv(), {
    unitFilter,
    maxUnits: args.includes("--all") ? Infinity : 3,
    log: (s) => console.log("  " + s),
  });
  for (const s of result.steps) console.log(`${s.ok ? "OK  " : "FAIL"} ${s.step}${s.detail ? ` – ${s.detail}` : ""}`);
  mkdirSync("out", { recursive: true });
  const file = `out/comap-discovery-${result.generated.replace(/[:.]/g, "-")}.json`;
  writeFileSync(file, JSON.stringify(result, null, 2));
  console.log(`Saved ${file}`);
  if (result.steps.some((s) => !s.ok)) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof ComapError ? `ERROR: ${e.message}` : e);
  process.exit(1);
});
