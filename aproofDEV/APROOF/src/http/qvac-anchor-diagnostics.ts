import { detectSolanaRpcProvider } from "../anchor/solana-rpc-provider.js";
import { isSolanaRpcRateLimited, messageOf } from "../anchor/solana-rpc-errors.js";
import { resolveEffectiveQvacAnchorMode } from "../qvac/qvac-demo-mode-env.js";
import { assessQvacDevnetReadinessCached } from "../qvac/qvac-readiness-cache.js";

export type QvacAnchorDiagnosticsPayload = {
  effective_qvac_anchor_mode: string;
  rpc_provider: string | null;
  rpc_provider_id: string | null;
  rpc_url_set: boolean;
  rpc_reachable: boolean | null;
  latest_blockhash_ok: boolean | null;
  wallet_public_key: string | null;
  wallet_balance: number | null;
  tx_send_capable: boolean | null;
  confirmation_capable: boolean | null;
  last_rpc_error: string | null;
  rate_limit_detected: boolean;
  RPC_RATE_LIMIT_STATUS: "healthy" | "degraded" | "rate_limited";
  readiness_cached: boolean;
  cached_readiness_age_ms: number;
  ready_for_devnet_anchor: boolean;
  failed_step: string | null;
  lines: string[];
};

function lineFlag(lines: string[], prefix: string): boolean {
  return lines.some((l) => l.startsWith(prefix));
}

function classifyRateLimitStatus(args: {
  effective: string;
  ready: boolean;
  failedStep: string | null;
  lastErr: string | null;
}): "healthy" | "degraded" | "rate_limited" {
  const rate =
    args.failedStep === "rpc_rate_limited_429" ||
    (args.lastErr != null && isSolanaRpcRateLimited(args.lastErr)) ||
    (args.lastErr != null && /rate limited|\b429\b/i.test(args.lastErr));
  if (rate) return "rate_limited";
  if (args.effective !== "solana_devnet") return "healthy";
  if (!args.ready) return "degraded";
  return "healthy";
}

/** Operator-facing JSON for GET /qvac/anchor/diagnostics (no secrets). */
export async function buildQvacAnchorDiagnosticsPayload(env: NodeJS.ProcessEnv = process.env): Promise<QvacAnchorDiagnosticsPayload> {
  const effective = resolveEffectiveQvacAnchorMode(env);
  const rpcUrlRaw = env.SOLANA_RPC_URL?.trim() ?? "";
  const rpc_url_set = rpcUrlRaw.length > 0;

  let rpc_provider: string | null = null;
  let rpc_provider_id: string | null = null;
  if (rpc_url_set) {
    const d = detectSolanaRpcProvider(rpcUrlRaw);
    rpc_provider = d.label;
    rpc_provider_id = d.id;
  }

  const readiness = await assessQvacDevnetReadinessCached({ env, submitProbeMemo: false });
  const lines = readiness.lines;
  const last_rpc_error = readiness.ERROR ?? null;
  const failed_step = readiness.FAILED_STEP ?? null;
  const rate_limit_detected =
    failed_step === "rpc_rate_limited_429" ||
    (last_rpc_error != null && isSolanaRpcRateLimited(last_rpc_error));

  const latest_blockhash_ok =
    effective === "local_sandbox"
      ? null
      : lineFlag(lines, "latest_blockhash_ok=true")
        ? true
        : failed_step === "latest_blockhash_failed" ||
            /\bblockhash\b/i.test(last_rpc_error ?? "") ||
            /\bLATEST_BLOCKHASH\b/i.test(lines.join("\n"))
          ? false
          : null;

  let rpc_reachable: boolean | null = null;
  if (effective === "local_sandbox") {
    rpc_reachable = null;
  } else if (!rpc_url_set) {
    rpc_reachable = false;
  } else if (failed_step === "rpc_unreachable") {
    rpc_reachable = false;
  } else if (
    lineFlag(lines, "latest_blockhash_ok=true") ||
    lineFlag(lines, "balance_lamports=") ||
    lineFlag(lines, "after_airdrop_balance_lamports=")
  ) {
    rpc_reachable = true;
  } else if (last_rpc_error != null) {
    const m = messageOf(last_rpc_error).toLowerCase();
    rpc_reachable = !(
      m.includes("econnrefused") ||
      m.includes("enotfound") ||
      m.includes("getaddrinfo") ||
      m.includes("fetch failed")
    );
  } else {
    rpc_reachable = null;
  }

  const wallet_public_key = readiness.WALLET_PUBLIC_KEY ?? null;
  const wallet_balance = readiness.BALANCE_LAMPORTS ?? null;

  const tx_send_capable =
    effective === "local_sandbox"
      ? null
      : readiness.READY_FOR_DEVNET_ANCHOR
        ? true
        : latest_blockhash_ok === true && wallet_balance != null && wallet_balance > 0
          ? true
          : latest_blockhash_ok === false || failed_step === "wallet_unfunded"
            ? false
            : null;

  const confirmation_capable =
    effective === "local_sandbox" ? null : readiness.READY_FOR_DEVNET_ANCHOR ? true : tx_send_capable;

  const RPC_RATE_LIMIT_STATUS = classifyRateLimitStatus({
    effective,
    ready: readiness.READY_FOR_DEVNET_ANCHOR,
    failedStep: failed_step,
    lastErr: last_rpc_error,
  });

  return {
    effective_qvac_anchor_mode: effective,
    rpc_provider,
    rpc_provider_id,
    rpc_url_set,
    rpc_reachable,
    latest_blockhash_ok,
    wallet_public_key,
    wallet_balance,
    tx_send_capable,
    confirmation_capable,
    last_rpc_error,
    rate_limit_detected,
    RPC_RATE_LIMIT_STATUS,
    readiness_cached: readiness.readiness_cached,
    cached_readiness_age_ms: readiness.cached_readiness_age_ms,
    ready_for_devnet_anchor: readiness.READY_FOR_DEVNET_ANCHOR,
    failed_step,
    lines,
  };
}
