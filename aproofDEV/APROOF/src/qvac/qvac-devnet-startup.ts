import { resolveAnchorMode } from "../anchor/solana-devnet-anchor.js";
import { assessQvacDevnetReadinessCached, stripReadinessCacheFields } from "./qvac-readiness-cache.js";
import type { QvacDevnetReadinessResult } from "./qvac-devnet-readiness.js";
import { resolveQvacDemoMode } from "./qvac-demo-mode-env.js";

/**
 * Before accepting traffic: when real Solana devnet anchoring is configured (`ANCHOR_MODE=solana-devnet`),
 * or when `APROOF_QVAC_DEMO_MODE=devnet`, require working Solana devnet config and sufficient balance.
 * @returns The assessment when devnet checks ran (success or failure); `null` when skipped.
 */
export async function validateQvacDevnetStartupOrExit(): Promise<QvacDevnetReadinessResult | null> {
  const anchor = resolveAnchorMode();
  const demo = resolveQvacDemoMode();
  if (anchor !== "solana-devnet" && demo !== "devnet") {
    console.info(
      "[startup] QVAC strict devnet validation skipped (ANCHOR_MODE is not solana-devnet and APROOF_QVAC_DEMO_MODE is not devnet).",
    );
    return null;
  }
  if (anchor !== "solana-devnet") {
    console.error(
      "[startup] APROOF_QVAC_DEMO_MODE=devnet requires ANCHOR_MODE=solana-devnet (and SOLANA_CLUSTER/SOLANA_RPC_URL as configured for devnet).",
    );
    process.exit(1);
  }
  const full = await assessQvacDevnetReadinessCached({ env: process.env, submitProbeMemo: false, forceRefresh: true });
  const r = stripReadinessCacheFields(full);
  for (const line of r.lines) console.log(`[startup] ${line}`);
  console.log(`[startup] READY_FOR_DEVNET_ANCHOR=${r.READY_FOR_DEVNET_ANCHOR}`);
  if (!r.READY_FOR_DEVNET_ANCHOR) {
    console.error(
      "[startup] ANCHOR_MODE=solana-devnet requires funded Solana devnet wallet + RPC config. Fix the errors above.",
    );
    process.exit(1);
  }
  return r;
}
