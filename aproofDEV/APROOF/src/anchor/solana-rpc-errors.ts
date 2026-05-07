/**
 * Normalize Solana web3.js / HTTP RPC failures for QVAC devnet diagnostics.
 */

import { formatAnchorFailureForPersistence } from "./anchor-failure-format.js";

/** Machine-stable marker (readiness taxonomy, logs). */
export const SOLANA_RPC_RATE_LIMIT_USER_MESSAGE = "RPC rate limited / 429";

export function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

export function isSolanaRpcRateLimited(err: unknown): boolean {
  const msg = messageOf(err);
  const any = err as { code?: string | number; status?: number };
  const codeStr = any?.code != null ? String(any.code) : "";
  const status = any?.status;
  const haystack = `${msg} ${codeStr} ${status ?? ""}`;
  return (
    /\b429\b/.test(haystack) ||
    /rate\s*limit/i.test(haystack) ||
    /too many requests/i.test(haystack)
  );
}

/** Alias / explicit name for operators and taxonomy. */
export function isRateLimitedRpcFailure(err: unknown): boolean {
  return isSolanaRpcRateLimited(err);
}

export function isTransientRpcFailure(err: unknown): boolean {
  const msg = messageOf(err).toLowerCase();
  const any = err as { code?: string; cause?: unknown };
  const code = (any.code && String(any.code).toUpperCase()) || "";
  if (
    /solana_config_invalid/i.test(msg) ||
    /non-retryable/i.test(msg) ||
    /invalid param/i.test(msg) ||
    /account not found/i.test(msg)
  ) {
    return false;
  }
  return (
    /econnreset|etimedout|socket hang up|fetch failed|network|502|503|504|timeout|timed out/i.test(msg) ||
    ["ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN"].includes(code)
  );
}

export function isRetryableSolanaRpcError(err: unknown): boolean {
  if (isRateLimitedRpcFailure(err)) return true;
  if (isTransientRpcFailure(err)) return true;
  const msg = messageOf(err);
  if (
    /blockhash not found|transactionexpired|block height exceeded|node is behind|deadline|signature not found|blockhash/i.test(
      msg,
    )
  ) {
    return true;
  }
  return false;
}

export function mapSolanaRpcCallerError(err: unknown, fallbackStep: string): { step: string; error: string } {
  const anyErr = err as { name?: string; failureStep?: string };
  if (anyErr?.name === "SolanaAnchorRpcError" && typeof anyErr.failureStep === "string" && anyErr.failureStep.trim()) {
    return {
      step: fallbackStep,
      error: formatAnchorFailureForPersistence(anyErr.failureStep, messageOf(err)),
    };
  }
  if (isSolanaRpcRateLimited(err)) {
    return { step: "rpc", error: SOLANA_RPC_RATE_LIMIT_USER_MESSAGE };
  }
  return { step: fallbackStep, error: messageOf(err) };
}

/** User-visible copy for a persisted FAILED_STEP value. */
export function displayMessageForAnchorFailureStep(step: string | null | undefined): string | null {
  if (!step) return null;
  switch (step) {
    case "rpc_rate_limited_429":
      return SOLANA_RPC_RATE_LIMIT_USER_MESSAGE;
    case "confirmation_timeout":
      return "Solana devnet transaction was submitted but confirmation did not complete in time. Check the explorer link for final status.";
    case "send_transaction_failed":
      return "Solana devnet transaction could not be submitted. The proof was still generated and hashed.";
    case "latest_blockhash_failed":
      return "Solana devnet RPC could not provide a recent blockhash. Try again or switch RPC endpoint.";
    case "wallet_funding":
      return null;
    default:
      return null;
  }
}
