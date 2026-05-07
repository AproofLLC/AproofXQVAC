import { assessQvacDevnetReadinessCached, stripReadinessCacheFields } from "./qvac-readiness-cache.js";
import type { QvacDevnetReadinessResult } from "./qvac-devnet-readiness.js";
import { resolveEffectiveQvacAnchorMode, resolveQvacDemoMode } from "./qvac-demo-mode-env.js";

/**
 * Safe one-shot env snapshot + devnet readiness after `dotenv` / process env is active.
 * Never logs secrets (keypair bytes, RPC API keys in URLs are not redacted here — put keys in headers elsewhere).
 *
 * When `devnetStartupReadiness` is passed (same process as `validateQvacDevnetStartupOrExit`), skips a duplicate
 * `assessQvacDevnetReadiness` RPC round for the common `APROOF_QVAC_DEMO_MODE=devnet` startup path.
 */
export async function printQvacAnchorBootDiagnostics(opts?: {
  env?: NodeJS.ProcessEnv;
  devnetStartupReadiness?: QvacDevnetReadinessResult | null;
}): Promise<void> {
  const env = opts?.env ?? process.env;
  const effective = resolveEffectiveQvacAnchorMode(env);
  const rpcSet = Boolean(env.SOLANA_RPC_URL?.trim());

  console.log("[QVAC-ANCHOR-BOOT]");
  console.log(`APROOF_QVAC_DEMO_MODE=${env.APROOF_QVAC_DEMO_MODE ?? ""}`);
  console.log(`ANCHOR_MODE=${env.ANCHOR_MODE ?? ""}`);
  console.log(`SOLANA_CLUSTER=${env.SOLANA_CLUSTER ?? ""}`);
  console.log(`SOLANA_RPC_URL_SET=${rpcSet}`);
  console.log(`SOLANA_KEYPAIR_PATH=${env.SOLANA_KEYPAIR_PATH ?? ""}`);
  console.log(`SOLANA_AUTO_AIRDROP_DEVNET=${env.SOLANA_AUTO_AIRDROP_DEVNET ?? ""}`);
  console.log(`SOLANA_TARGET_BALANCE_SOL=${env.SOLANA_TARGET_BALANCE_SOL ?? ""}`);
  console.log(`EFFECTIVE_QVAC_ANCHOR_MODE=${effective}`);

  if (effective !== "solana_devnet") {
    console.log("WALLET_PUBLIC_KEY=");
    console.log("WALLET_BALANCE_LAMPORTS=");
    console.log("DEVNET_READY=false");
    console.log("DEVNET_READY_FAILURE_STEP=effective_mode");
    return;
  }

  const reuse =
    opts?.devnetStartupReadiness != null &&
    resolveQvacDemoMode(env) === "devnet" &&
    opts.devnetStartupReadiness.EFFECTIVE_QVAC_ANCHOR_MODE === "solana_devnet";
  const r = reuse
    ? opts.devnetStartupReadiness!
    : await assessQvacDevnetReadinessCached({ env, submitProbeMemo: false }).then(stripReadinessCacheFields);
  console.log(`WALLET_PUBLIC_KEY=${r.WALLET_PUBLIC_KEY ?? ""}`);
  console.log(
    `WALLET_BALANCE_LAMPORTS=${r.BALANCE_LAMPORTS != null ? String(r.BALANCE_LAMPORTS) : ""}`,
  );
  console.log(`DEVNET_READY=${r.READY_FOR_DEVNET_ANCHOR}`);
  console.log(`DEVNET_READY_FAILURE_STEP=${r.READY_FOR_DEVNET_ANCHOR ? "" : r.FAILED_STEP ?? ""}`);
}
