/**
 * Stable QVAC devnet failure labels for operators (readiness / smoke / logs).
 */
import { parseAnchorFailureFromPersistence } from "../anchor/anchor-failure-format.js";

export function toQvacDevnetDiagnosticFailedStep(internalStep: string, error: string): string {
  const fromFormatted = parseAnchorFailureFromPersistence(error).step;
  if (fromFormatted) return fromFormatted;

  const e = error.toLowerCase();
  if (internalStep === "rpc" && e.includes("solana_rpc_url is required")) return "missing_SOLANA_RPC_URL";
  if (internalStep === "SOLANA_CLUSTER") return "invalid_SOLANA_CLUSTER";
  if (internalStep === "ANCHOR_MODE") return "env_not_loaded";

  const rpcish =
    internalStep === "rpc" ||
    internalStep === "LATEST_BLOCKHASH" ||
    internalStep === "RPC_BALANCE" ||
    internalStep === "AIRDROP";
  if (rpcish) {
    if (e.includes("rate limited") || e.includes("429")) return "rpc_rate_limited_429";
    if (
      e.includes("econnrefused") ||
      e.includes("enotfound") ||
      e.includes("fetch failed") ||
      e.includes("socket hang up") ||
      e.includes("network error")
    ) {
      return "rpc_unreachable";
    }
  }
  if (internalStep === "LATEST_BLOCKHASH") return "latest_blockhash_failed";
  if (internalStep === "WALLET_LOAD") return "wallet_missing";
  if (internalStep === "SOLANA_CONFIG") {
    if (e.includes("create") || e.includes("mkdir")) return "wallet_create_failed";
    return "wallet_missing";
  }
  if (internalStep === "RPC_BALANCE") return "rpc_unreachable";
  if (internalStep === "FUNDING") return "wallet_unfunded";
  if (internalStep === "AIRDROP") {
    if (e.includes("funding") || e.includes("unavailable")) return "wallet_unfunded";
    return "airdrop_failed";
  }
  if (internalStep === "MEMO_PROBE") {
    if (/timeout|stalled|pending/i.test(error)) return "confirmation_timeout";
    return "memo_probe_failed";
  }
  if (internalStep === "effective_mode") return "effective_mode";
  return internalStep;
}

export function appendQvacDevnetWalletFundInstructions(lines: string[], walletPublicKey: string): void {
  lines.push("---");
  lines.push("Wallet unfunded or automatic airdrop did not reach the target balance.");
  lines.push(`Fund this Solana devnet wallet: ${walletPublicKey}`);
  lines.push("Then rerun: npm run qvac:devnet:ready");
  lines.push(
    "Tip: https://api.devnet.solana.com is often rate-limited (HTTP 429). Prefer a dedicated devnet RPC (Alchemy, Helius, QuickNode, Triton, …).",
  );
}
