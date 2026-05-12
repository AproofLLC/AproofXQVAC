import { Connection } from "@solana/web3.js";
import {
  resolveAnchorMode,
  resolveSolanaDevnetConfig,
  loadOrCreateAnchorKeypair,
  getWalletBalanceLamports,
  ensureDevnetBalanceLamports,
  submitSolanaDevnetMemo,
  buildSolanaExplorerUrl,
} from "../anchor/solana-devnet-anchor.js";
import { mapSolanaRpcCallerError } from "../anchor/solana-rpc-errors.js";
import {
  appendQvacDevnetWalletFundInstructions,
  toQvacDevnetDiagnosticFailedStep,
} from "./qvac-devnet-diagnostic-steps.js";
import {
  resolveEffectiveQvacAnchorMode,
  type EffectiveQvacAnchorMode,
} from "./qvac-demo-mode-env.js";

export type QvacDevnetReadinessResult = {
  READY_FOR_DEVNET_ANCHOR: boolean;
  EFFECTIVE_QVAC_ANCHOR_MODE: EffectiveQvacAnchorMode;
  FAILED_STEP?: string;
  ERROR?: string;
  /** Present when checks reach a funded wallet (success path). */
  WALLET_PUBLIC_KEY?: string;
  BALANCE_LAMPORTS?: number;
  lines: string[];
};

function readinessFail(
  lines: string[],
  effective: EffectiveQvacAnchorMode,
  internalStep: string,
  error: string,
  walletPk?: string,
): QvacDevnetReadinessResult {
  const diag = toQvacDevnetDiagnosticFailedStep(internalStep, error);
  lines.push(`FAILED_STEP=${diag}`);
  lines.push(`ERROR=${error}`);
  lines.push("READY_FOR_DEVNET_ANCHOR=false");
  if (
    walletPk?.trim() &&
    (diag === "wallet_unfunded" ||
      diag === "airdrop_failed" ||
      diag === "rpc_rate_limited_429" ||
      diag === "rpc_unreachable")
  ) {
    appendQvacDevnetWalletFundInstructions(lines, walletPk);
  }
  return {
    READY_FOR_DEVNET_ANCHOR: false,
    EFFECTIVE_QVAC_ANCHOR_MODE: effective,
    FAILED_STEP: diag,
    ERROR: error,
    lines,
  };
}

/**
 * Shared checks for `qvac:devnet:ready`, strict QVAC devnet startup, and anchor smoke.
 * When effective mode is `local_sandbox`, returns READY_FOR_DEVNET_ANCHOR=false without treating it as a misconfiguration.
 */
export async function assessQvacDevnetReadiness(opts?: {
  env?: NodeJS.ProcessEnv;
  /** When true or `QVAC_DEVNET_READY_SUBMIT_MEMO=1`, submits one memo tx (optional smoke). */
  submitProbeMemo?: boolean;
}): Promise<QvacDevnetReadinessResult> {
  const env = opts?.env ?? process.env;
  const lines: string[] = [];
  const effective = resolveEffectiveQvacAnchorMode(env);
  lines.push(`EFFECTIVE_QVAC_ANCHOR_MODE=${effective}`);
  lines.push(`APROOF_QVAC_DEMO_MODE=${env.APROOF_QVAC_DEMO_MODE ?? "(unset)"}`);
  lines.push(`ANCHOR_MODE=${env.ANCHOR_MODE ?? "(unset → mock)"}`);
  lines.push(`SOLANA_CLUSTER=${env.SOLANA_CLUSTER ?? "(unset — required)"}`);
  lines.push(
    `SOLANA_RPC_URL=${env.SOLANA_RPC_URL?.trim() ? "[set]" : effective === "solana_devnet" && !env.SOLANA_DEVNET_RPC_URL?.trim() ? "(unset — required for solana_devnet readiness)" : "(unset)"}`,
  );
  lines.push(`SOLANA_DEVNET_RPC_URL=${env.SOLANA_DEVNET_RPC_URL?.trim() ? "[set]" : "(unset)"}`);
  lines.push(`SOLANA_KEYPAIR_PATH=${env.SOLANA_KEYPAIR_PATH?.trim() ? "[set]" : "(default)"}`);
  lines.push(`SOLANA_WALLET_SECRET=${env.SOLANA_WALLET_SECRET?.trim() ? "[set]" : "(unset)"}`);

  if (effective === "local_sandbox") {
    lines.push(
      "note: EFFECTIVE_QVAC_ANCHOR_MODE=local_sandbox — Solana devnet chain submission is not active for this configuration.",
    );
    lines.push("READY_FOR_DEVNET_ANCHOR=false");
    return {
      READY_FOR_DEVNET_ANCHOR: false,
      EFFECTIVE_QVAC_ANCHOR_MODE: effective,
      FAILED_STEP: toQvacDevnetDiagnosticFailedStep("effective_mode", "EFFECTIVE_QVAC_ANCHOR_MODE=local_sandbox"),
      ERROR: "EFFECTIVE_QVAC_ANCHOR_MODE=local_sandbox",
      lines,
    };
  }

  const anchor = resolveAnchorMode(env);
  if (anchor !== "solana-devnet") {
    const msg = `ANCHOR_MODE must be solana-devnet for solana_devnet anchoring (got "${anchor}")`;
    return readinessFail(lines, effective, "ANCHOR_MODE", msg);
  }

  const clusterRaw = env.SOLANA_CLUSTER?.trim();
  if (!clusterRaw) {
    const msg = "SOLANA_CLUSTER must be explicitly set to devnet.";
    return readinessFail(lines, effective, "SOLANA_CLUSTER", msg);
  }
  if (clusterRaw !== "devnet") {
    const msg = "SOLANA_CLUSTER must be devnet";
    return readinessFail(lines, effective, "SOLANA_CLUSTER", msg);
  }

  if (!env.SOLANA_RPC_URL?.trim() && !env.SOLANA_DEVNET_RPC_URL?.trim()) {
    const msg =
      "SOLANA_RPC_URL or SOLANA_DEVNET_RPC_URL is required for solana_devnet readiness checks (set explicitly; implicit cluster RPC is not accepted here).";
    return readinessFail(lines, effective, "rpc", msg);
  }

  let config;
  try {
    config = resolveSolanaDevnetConfig(env);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return readinessFail(lines, effective, "SOLANA_CONFIG", msg);
  }

  lines.push(`resolved_wallet_path=${config.keypairPathAbsolute}`);
  lines.push(`resolved_rpc_url=${config.rpcUrl}`);
  lines.push(`resolved_explorer_base=${config.explorerBaseUrl}`);
  const explorerProbeUrl = buildSolanaExplorerUrl("EXAMPLE_SIGNATURE", config.explorerBaseUrl, config.cluster);
  lines.push(`explorer_url_probe=${explorerProbeUrl}`);
  if (!/cluster=devnet/i.test(explorerProbeUrl)) {
    return readinessFail(lines, effective, "EXPLORER_URL", "explorer URL construction must include cluster=devnet");
  }
  lines.push(`operational_target_lamports=${config.operationalTargetLamports}`);
  lines.push(`airdrop_max_rounds=${config.airdropMaxRounds}`);

  let kp;
  try {
    kp = await loadOrCreateAnchorKeypair(config);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return readinessFail(lines, effective, "WALLET_LOAD", msg);
  }

  const walletPk = kp.publicKey.toBase58();
  lines.push(`wallet_public_key=${walletPk}`);

  const connection = new Connection(config.rpcUrl, "confirmed");
  try {
    const bh = await connection.getLatestBlockhash("confirmed");
    lines.push(`latest_blockhash_ok=true last_valid_block_height=${bh.lastValidBlockHeight}`);
  } catch (e) {
    const { step, error } = mapSolanaRpcCallerError(e, "LATEST_BLOCKHASH");
    return readinessFail(lines, effective, step, error, walletPk);
  }

  let balance: number;
  try {
    balance = await getWalletBalanceLamports(connection, kp);
  } catch (e) {
    const { step, error } = mapSolanaRpcCallerError(e, "RPC_BALANCE");
    return readinessFail(lines, effective, step, error, walletPk);
  }
  lines.push(`balance_lamports=${balance}`);

  const needLamports = config.operationalTargetLamports;
  let finalBalanceLamports = balance;
  let funded = balance >= needLamports;
  if (!funded) {
    lines.push(`funding_below_target=true (need >= ${needLamports} lamports)`);
    if (!config.autoAirdropDevnet) {
      const msg = "fund wallet or set SOLANA_AUTO_AIRDROP_DEVNET=true for automatic airdrop attempts";
      return readinessFail(lines, effective, "FUNDING", msg, walletPk);
    }
    try {
      const b2 = await ensureDevnetBalanceLamports(connection, kp, config);
      lines.push(`after_airdrop_balance_lamports=${b2}`);
      finalBalanceLamports = b2;
      funded = b2 >= needLamports;
    } catch (e) {
      const { step, error } = mapSolanaRpcCallerError(e, "AIRDROP");
      return readinessFail(lines, effective, step, error, walletPk);
    }
  }

  if (!funded) {
    const msg = `balance still below operational target after airdrop attempts (need >= ${needLamports} lamports)`;
    return readinessFail(lines, effective, "FUNDING", msg, walletPk);
  }

  const submitProbe = opts?.submitProbeMemo === true || env.QVAC_DEVNET_READY_SUBMIT_MEMO === "1";
  if (submitProbe) {
    lines.push("--- optional memo probe (QVAC_DEVNET_READY_SUBMIT_MEMO=1) ---");
    try {
      const probeRoot = `qvac_ready_probe_${new Date().toISOString()}`;
      const r = await submitSolanaDevnetMemo({
        config,
        rootHash: probeRoot,
        proofCount: 0,
        createdAtIso: new Date().toISOString(),
      });
      lines.push(`memo_probe_tx_signature=${r.tx_signature}`);
      lines.push(`memo_probe_explorer_url=${r.explorer_url}`);
      const ex = String(r.explorer_url ?? "");
      if (!/cluster=devnet/i.test(ex)) {
        const msg = "explorer URL must reference devnet (expected cluster=devnet in memo probe link)";
        return readinessFail(lines, effective, "MEMO_PROBE", msg, walletPk);
      }
    } catch (e) {
      const { step, error } = mapSolanaRpcCallerError(e, "MEMO_PROBE");
      return readinessFail(lines, effective, step, error, walletPk);
    }
  }

  lines.push(`WALLET_PUBLIC_KEY=${walletPk}`);
  lines.push(`BALANCE_LAMPORTS=${finalBalanceLamports}`);
  lines.push("READY_FOR_DEVNET_ANCHOR=true");
  return {
    READY_FOR_DEVNET_ANCHOR: true,
    EFFECTIVE_QVAC_ANCHOR_MODE: effective,
    WALLET_PUBLIC_KEY: walletPk,
    BALANCE_LAMPORTS: finalBalanceLamports,
    lines,
  };
}
