/**
 * Pure helpers for devnet-only wallet CLI scripts (testable, no side effects here).
 */
import path from "node:path";

/** Public devnet RPC default for local `wallet:ensure` / `wallet:balance` only — production anchoring still requires explicit SOLANA_RPC_URL. */
export const WALLET_CLI_DEVNET_RPC_DEFAULT = "https://api.devnet.solana.com";

export const DEFAULT_ENSURE_TARGET_SOL = 0.05;

const LAMPORTS_PER_SOL = 1_000_000_000;

const FORBIDDEN_CLUSTERS = new Set(["mainnet-beta", "mainnet", "testnet", "localnet"]);

/**
 * Reject anything other than devnet or unset (treat unset as devnet).
 */
export function assertWalletCliClusterIsDevnet(clusterRaw: string | undefined): void {
  const c = (clusterRaw ?? "").trim().toLowerCase();
  if (c === "" || c === "devnet") return;
  if (FORBIDDEN_CLUSTERS.has(c)) {
    throw new Error(
      `SOLANA_CLUSTER_INVALID: wallet CLI is devnet-only. Refusing cluster "${clusterRaw}" (mainnet/testnet/localnet not allowed).`,
    );
  }
  throw new Error(`SOLANA_CLUSTER_INVALID: expected devnet (got "${clusterRaw}")`);
}

export function resolveWalletCliRpcUrl(env: NodeJS.ProcessEnv): string {
  const u = env.SOLANA_RPC_URL?.trim();
  return u && u.length > 0 ? u : WALLET_CLI_DEVNET_RPC_DEFAULT;
}

/**
 * Default keypair relative to `cwd` (run from APROOF — resolves to APROOF/.local/solana/anchor-devnet.json).
 */
export function resolveWalletKeypairAbsolute(cwd: string, env: NodeJS.ProcessEnv): string {
  const rel =
    env.SOLANA_KEYPAIR_PATH?.trim() ||
    path.join(".local", "solana", "anchor-devnet.json");
  return path.resolve(cwd, rel);
}

/**
 * Target for `wallet:ensure`: MIN lamports wins; else TARGET_SOL; else DEFAULT_ENSURE_TARGET_SOL.
 */
export function parseWalletEnsureTargetLamports(env: NodeJS.ProcessEnv): number {
  const minRaw = env.SOLANA_MIN_BALANCE_LAMPORTS?.trim();
  if (minRaw && Number.isFinite(Number(minRaw))) {
    const n = Math.floor(Number(minRaw));
    return n > 0 ? n : 0;
  }
  const solRaw = env.SOLANA_TARGET_BALANCE_SOL?.trim();
  if (solRaw && Number.isFinite(Number(solRaw))) {
    const sol = Number(solRaw);
    return sol > 0 ? Math.floor(sol * LAMPORTS_PER_SOL) : 0;
  }
  return Math.floor(DEFAULT_ENSURE_TARGET_SOL * LAMPORTS_PER_SOL);
}

/** Parse keypair JSON; throws if invalid shape (64-byte uint array). */
export function keypairFromSecretKeyJson(raw: string): Uint8Array {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("SOLANA_KEYPAIR_INVALID: keypair file is not valid JSON.");
  }
  if (!Array.isArray(parsed) || parsed.length !== 64 || parsed.some((n) => !Number.isInteger(n))) {
    throw new Error("SOLANA_KEYPAIR_INVALID: keypair file must be a 64-byte integer array.");
  }
  return Uint8Array.from(parsed as number[]);
}
