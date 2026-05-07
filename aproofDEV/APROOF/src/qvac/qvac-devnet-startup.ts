import { assessQvacDevnetReadinessCached, stripReadinessCacheFields } from "./qvac-readiness-cache.js";
import type { QvacDevnetReadinessResult } from "./qvac-devnet-readiness.js";
import { resolveQvacDemoMode } from "./qvac-demo-mode-env.js";

/**
 * Before accepting traffic: when `APROOF_QVAC_DEMO_MODE=devnet`, require working Solana devnet config
 * and sufficient balance (with optional airdrop same as writer).
 * @returns The assessment when devnet demo mode ran the check (success or failure); `null` when skipped.
 */
export async function validateQvacDevnetStartupOrExit(): Promise<QvacDevnetReadinessResult | null> {
  if (resolveQvacDemoMode() !== "devnet") {
    console.info("[startup] QVAC strict devnet validation skipped (APROOF_QVAC_DEMO_MODE is local or unset).");
    return null;
  }
  const { resolveAnchorMode } = await import("../anchor/solana-devnet-anchor.js");
  if (resolveAnchorMode() !== "solana-devnet") {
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
      "[startup] APROOF_QVAC_DEMO_MODE=devnet requires funded Solana devnet wallet + ANCHOR_MODE=solana-devnet. Fix the errors above.",
    );
    process.exit(1);
  }
  return r;
}
