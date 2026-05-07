import { isRateLimitedRpcFailure, isRetryableSolanaRpcError } from "./solana-rpc-errors.js";
import { isSolanaRpcDemoFastRetry } from "./solana-retry-profile.js";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jitterMs(base: number): number {
  const j = Math.floor(Math.random() * base * 0.3);
  return base + j;
}

export type RpcRetryOpts = {
  /** Logging / metrics tag */
  label: string;
  maxAttempts?: number;
};

/**
 * Exponential backoff with jitter for transient Solana JSON-RPC failures (including HTTP 429).
 * Non-retryable errors (config, invalid params) propagate immediately.
 */
export async function withRpcRetry<T>(fn: () => Promise<T>, opts: RpcRetryOpts): Promise<T> {
  const fast = isSolanaRpcDemoFastRetry();
  const requested = opts.maxAttempts ?? 7;
  const maxAttempts = fast ? Math.min(requested, 2) : requested;
  const expCap = fast ? 2_500 : 14_000;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (!isRetryableSolanaRpcError(e) || attempt >= maxAttempts) {
        throw e;
      }
      const rate = isRateLimitedRpcFailure(e);
      const base = fast ? (rate ? 250 : 120) : rate ? 900 : 350;
      const exp = Math.min(expCap, base * 2 ** (attempt - 1));
      await sleep(jitterMs(exp));
    }
  }
  throw lastErr;
}
