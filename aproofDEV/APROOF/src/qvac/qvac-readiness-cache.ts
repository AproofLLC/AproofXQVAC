import { assessQvacDevnetReadiness, type QvacDevnetReadinessResult } from "./qvac-devnet-readiness.js";

export type QvacDevnetReadinessCachedResult = QvacDevnetReadinessResult & {
  readiness_cached: boolean;
  cached_readiness_age_ms: number;
};

const DEFAULT_TTL_MS = 12_000;

let cache: { fingerprint: string; atMs: number; result: QvacDevnetReadinessResult } | null = null;

function envFingerprint(env: NodeJS.ProcessEnv): string {
  return [
    env.ANCHOR_MODE ?? "",
    env.SOLANA_RPC_URL ?? "",
    env.SOLANA_CLUSTER ?? "",
    env.SOLANA_KEYPAIR_PATH ?? "",
    env.SOLANA_AUTO_AIRDROP_DEVNET ?? "",
    env.SOLANA_AUTOCREATE_DEVNET_WALLET ?? "",
    env.SOLANA_MIN_BALANCE_LAMPORTS ?? "",
    env.SOLANA_TARGET_BALANCE_SOL ?? "",
    env.APROOF_QVAC_DEMO_MODE ?? "",
  ].join("\0");
}

/** Drop process-wide readiness snapshot (e.g. after env file reload in long-lived dev servers). */
export function invalidateQvacReadinessCache(): void {
  cache = null;
}

export function stripReadinessCacheFields(full: QvacDevnetReadinessCachedResult): QvacDevnetReadinessResult {
  const { readiness_cached: _c, cached_readiness_age_ms: _a, ...rest } = full;
  return rest;
}

/**
 * De-duplicates `assessQvacDevnetReadiness` within a short TTL for the same env fingerprint.
 * Use `forceRefresh: true` for strict gates (startup) so the first assessment is always live, while populating the cache for follow-on calls.
 */
export async function assessQvacDevnetReadinessCached(opts?: {
  env?: NodeJS.ProcessEnv;
  submitProbeMemo?: boolean;
  forceRefresh?: boolean;
  ttlMs?: number;
}): Promise<QvacDevnetReadinessCachedResult> {
  const env = opts?.env ?? process.env;
  const now = Date.now();
  const fp = envFingerprint(env);
  const bypassCache = opts?.submitProbeMemo === true || opts?.forceRefresh === true;
  const ttl = opts?.ttlMs ?? DEFAULT_TTL_MS;

  if (!bypassCache && cache && cache.fingerprint === fp && now - cache.atMs < ttl) {
    return {
      ...cache.result,
      readiness_cached: true,
      cached_readiness_age_ms: now - cache.atMs,
    };
  }

  const result = await assessQvacDevnetReadiness({ env, submitProbeMemo: opts?.submitProbeMemo });
  if (!bypassCache) {
    cache = { fingerprint: fp, atMs: now, result };
  } else if (opts?.forceRefresh === true && opts?.submitProbeMemo !== true) {
    cache = { fingerprint: fp, atMs: now, result };
  }

  return {
    ...result,
    readiness_cached: false,
    cached_readiness_age_ms: 0,
  };
}
