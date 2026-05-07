/**
 * Shorter backoff / fewer effective attempts for QVAC demo so 429 paths fail fast without hanging the operator.
 */
export function isSolanaRpcDemoFastRetry(env: NodeJS.ProcessEnv = process.env): boolean {
  const q = env.APROOF_QVAC_DEMO_MODE?.trim().toLowerCase();
  if (q === "local" || q === "devnet") return true;
  const fr = env.APROOF_SOLANA_DEMO_FAST_RETRY?.trim().toLowerCase();
  return fr === "1" || fr === "true";
}
