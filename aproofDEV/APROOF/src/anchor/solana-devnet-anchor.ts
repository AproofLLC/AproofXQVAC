import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";

import { formatAnchorFailureForPersistence } from "./anchor-failure-format.js";
import {
  SOLANA_RPC_RATE_LIMIT_USER_MESSAGE,
  displayMessageForAnchorFailureStep,
  isRetryableSolanaRpcError,
  isSolanaRpcRateLimited,
} from "./solana-rpc-errors.js";
import { withRpcRetry } from "./solana-rpc-retry.js";
import { detectSolanaRpcProvider } from "./solana-rpc-provider.js";

const ANCHOR_DEBUG = process.env.APROOF_ANCHOR_DEBUG === "1";
const SOLANA_MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

const DEVNET_AIRDROP_ATTEMPTS = 3;
const BLOCKHASH_TTL_MS = 45_000;
const BALANCE_RECHECK_TTL_MS = 20_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Thrown when the transaction landed on the wire but confirmation could not be verified. */
export class SolanaAnchorConfirmationPendingError extends Error {
  readonly name = "SolanaAnchorConfirmationPendingError";
  constructor(
    public readonly partial: {
      tx_signature: string;
      explorer_url: string;
      wallet_public_key: string;
      memo_payload: Record<string, unknown>;
      anchored_at: string;
      last_error_message: string;
      on_chain_slot: string | null;
    },
  ) {
    super("ANCHOR_CONFIRMATION_PENDING");
  }
}

/** Typed anchor / RPC failure for coordinator mapping to FAILED_STEP. */
export class SolanaAnchorRpcError extends Error {
  readonly name = "SolanaAnchorRpcError";
  constructor(
    public readonly failureStep: string,
    message: string,
  ) {
    super(message);
  }
}

/** User-facing copy when devnet wallet cannot be funded (airdrop/RPC). Proof generation is unaffected. */
export const ANCHOR_DEVNET_FUNDING_USER_MESSAGE =
  "Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted.";

/** User-facing copy when the memo transaction cannot be confirmed (RPC / confirmation). */
export const ANCHOR_DEVNET_TX_USER_MESSAGE =
  "Anchor transaction failed because Solana devnet funding or RPC confirmation was unavailable. The AProof proof was still generated and hashed.";

export type AnchorMode = "solana-devnet" | "sandbox-mock";
export type ResolvedAnchorMode = "solana-devnet" | "sandbox" | "mock" | "disabled";

export type SolanaAnchorResult = {
  tx_signature: string;
  wallet_public_key: string;
  confirmation_status: string;
  explorer_url: string;
  anchored_at: string;
  memo_payload: Record<string, unknown>;
  on_chain_slot: string | null;
};

export type SolanaDevnetConfig = {
  rpcUrl: string;
  cluster: string;
  keypairPath: string;
  keypairPathAbsolute: string;
  explorerBaseUrl: string;
  autoCreateDevnetWallet: boolean;
  autoAirdropDevnet: boolean;
  minBalanceLamports: number;
  operationalTargetLamports: number;
  airdropMaxRounds: number;
};

const connectionByRpcUrl = new Map<string, Connection>();
const blockhashCache = new Map<
  string,
  { blockhash: string; lastValidBlockHeight: number; fetchedAtMs: number }
>();
let balanceShortCache: { key: string; balance: number; atMs: number } | null = null;

export function getSharedDevnetConnection(rpcUrl: string): Connection {
  let c = connectionByRpcUrl.get(rpcUrl);
  if (!c) {
    c = new Connection(rpcUrl, { commitment: "confirmed" });
    connectionByRpcUrl.set(rpcUrl, c);
  }
  return c;
}

export function invalidateDevnetAnchorCaches(rpcUrl?: string): void {
  balanceShortCache = null;
  if (rpcUrl) {
    blockhashCache.delete(rpcUrl);
    return;
  }
  blockhashCache.clear();
}

export function resolveAnchorMode(env: NodeJS.ProcessEnv = process.env): ResolvedAnchorMode {
  const raw = env.ANCHOR_MODE?.trim().toLowerCase();
  if (raw === "solana-devnet") return "solana-devnet";
  if (!raw || raw === "mock") return "mock";
  if (raw === "sandbox") return "sandbox";
  if (raw === "disabled" || raw === "off" || raw === "none") return "disabled";
  return "mock";
}

export function resolveSolanaDevnetConfig(env: NodeJS.ProcessEnv = process.env): SolanaDevnetConfig {
  const rawRpc = env.SOLANA_RPC_URL?.trim();
  if (!rawRpc || rawRpc.length === 0) {
    throw new Error(
      "SOLANA_CONFIG_INVALID: SOLANA_RPC_URL is required for Solana devnet anchoring (no implicit public cluster RPC fallback).",
    );
  }
  const rpcUrl = rawRpc;
  const clusterRaw = env.SOLANA_CLUSTER?.trim();
  if (!clusterRaw) {
    throw new Error("SOLANA_CONFIG_INVALID: SOLANA_CLUSTER must be explicitly set to devnet.");
  }
  if (clusterRaw !== "devnet") {
    throw new Error("SOLANA_CONFIG_INVALID: SOLANA_CLUSTER must be devnet.");
  }
  const cluster = clusterRaw;
  const autoCreateDevnetWallet = env.SOLANA_AUTOCREATE_DEVNET_WALLET?.trim().toLowerCase() === "true";
  const autoAirdropDevnet = env.SOLANA_AUTO_AIRDROP_DEVNET?.trim().toLowerCase() === "true";
  const minBalanceLamports = Number(env.SOLANA_MIN_BALANCE_LAMPORTS?.trim() || "10000000");
  const targetSolParsed = env.SOLANA_TARGET_BALANCE_SOL?.trim();
  const targetSol = targetSolParsed ? Number(targetSolParsed) : 0;
  const targetBalanceLamports =
    Number.isFinite(targetSol) && targetSol > 0 ? Math.floor(targetSol * LAMPORTS_PER_SOL) : 0;
  const operationalTargetLamports = Math.max(minBalanceLamports, targetBalanceLamports);
  const defaultAirdropRounds =
    operationalTargetLamports > minBalanceLamports
      ? Math.min(260, Math.ceil(targetBalanceLamports / LAMPORTS_PER_SOL) + 25)
      : DEVNET_AIRDROP_ATTEMPTS;
  const airdropMaxRoundsRaw = env.SOLANA_AIRDROP_MAX_ROUNDS?.trim();
  const airdropMaxRounds =
    airdropMaxRoundsRaw && Number.isFinite(Number(airdropMaxRoundsRaw)) && Number(airdropMaxRoundsRaw) > 0
      ? Number(airdropMaxRoundsRaw)
      : defaultAirdropRounds;
  const keypairPath = env.SOLANA_KEYPAIR_PATH?.trim() || ".local/solana/anchor-devnet.json";
  const keypairPathAbsolute = path.resolve(process.cwd(), keypairPath);
  const explorerBaseUrl = env.SOLANA_EXPLORER_BASE_URL?.trim() || "https://explorer.solana.com";
  if (!autoCreateDevnetWallet && !existsSync(keypairPathAbsolute)) {
    throw new Error("SOLANA_CONFIG_INVALID: SOLANA_KEYPAIR_PATH file does not exist.");
  }
  if (!Number.isFinite(airdropMaxRounds) || airdropMaxRounds <= 0) {
    throw new Error("SOLANA_CONFIG_INVALID: SOLANA_AIRDROP_MAX_ROUNDS must be a positive number.");
  }
  return {
    rpcUrl,
    cluster,
    keypairPath,
    keypairPathAbsolute,
    explorerBaseUrl,
    autoCreateDevnetWallet,
    autoAirdropDevnet,
    minBalanceLamports,
    operationalTargetLamports,
    airdropMaxRounds,
  };
}

export async function loadAnchorKeypairFromPath(keypairPath: string): Promise<Keypair> {
  let raw: string;
  try {
    raw = await readFile(keypairPath, "utf8");
  } catch {
    throw new Error("SOLANA_CONFIG_INVALID: SOLANA_KEYPAIR_PATH does not exist or is not readable.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("SOLANA_CONFIG_INVALID: keypair file is not valid JSON.");
  }
  if (!Array.isArray(parsed) || parsed.length !== 64 || parsed.some((n) => !Number.isInteger(n))) {
    throw new Error("SOLANA_CONFIG_INVALID: keypair file must be a 64-byte integer array.");
  }
  return Keypair.fromSecretKey(Uint8Array.from(parsed as number[]));
}

export async function loadOrCreateAnchorKeypair(config: SolanaDevnetConfig): Promise<Keypair> {
  if (existsSync(config.keypairPathAbsolute)) {
    return loadAnchorKeypairFromPath(config.keypairPathAbsolute);
  }
  if (!config.autoCreateDevnetWallet) {
    throw new Error("SOLANA_CONFIG_INVALID: keypair missing and SOLANA_AUTOCREATE_DEVNET_WALLET is false.");
  }
  const keypair = Keypair.generate();
  await mkdir(path.dirname(config.keypairPathAbsolute), { recursive: true });
  await writeFile(config.keypairPathAbsolute, JSON.stringify(Array.from(keypair.secretKey)), "utf8");
  try {
    await chmod(config.keypairPathAbsolute, 0o600);
  } catch {
    /* best effort */
  }
  console.info(`[anchor] Created devnet wallet at: ${config.keypairPathAbsolute}`);
  console.info(`[anchor] Wallet public key: ${keypair.publicKey.toBase58()}`);
  return keypair;
}

export function buildCanonicalMemoPayload(params: {
  rootHash: string;
  proofCount: number;
  createdAtIso: string;
}): Record<string, unknown> {
  return {
    protocol: "aproof",
    anchor_version: "solana-devnet-v1",
    root_hash: params.rootHash,
    proof_count: params.proofCount,
    subject_scope: "sandbox",
    created_at: params.createdAtIso,
  };
}

export function buildSolanaExplorerUrl(signature: string, explorerBaseUrl: string, cluster: string): string {
  const suffix = cluster === "devnet" ? "?cluster=devnet" : "";
  return `${explorerBaseUrl.replace(/\/+$/, "")}/tx/${signature}${suffix}`;
}

export async function getWalletBalanceLamports(connection: Connection, keypair: Keypair): Promise<number> {
  return withRpcRetry(() => connection.getBalance(keypair.publicKey, "confirmed"), {
    label: "getBalance",
  });
}

async function getLatestBlockhashCached(connection: Connection, rpcUrl: string): Promise<{
  blockhash: string;
  lastValidBlockHeight: number;
}> {
  const now = Date.now();
  const hit = blockhashCache.get(rpcUrl);
  if (hit && now - hit.fetchedAtMs < BLOCKHASH_TTL_MS) {
    return { blockhash: hit.blockhash, lastValidBlockHeight: hit.lastValidBlockHeight };
  }
  const bh = await withRpcRetry(() => connection.getLatestBlockhash("confirmed"), {
    label: "getLatestBlockhash",
  });
  blockhashCache.set(rpcUrl, {
    blockhash: bh.blockhash,
    lastValidBlockHeight: bh.lastValidBlockHeight,
    fetchedAtMs: now,
  });
  return { blockhash: bh.blockhash, lastValidBlockHeight: bh.lastValidBlockHeight };
}

export async function ensureDevnetBalanceLamports(
  connection: Connection,
  keypair: Keypair,
  config: SolanaDevnetConfig,
): Promise<number> {
  const cacheKey = `${config.rpcUrl}:${keypair.publicKey.toBase58()}`;
  const now = Date.now();
  if (
    balanceShortCache &&
    balanceShortCache.key === cacheKey &&
    now - balanceShortCache.atMs < BALANCE_RECHECK_TTL_MS &&
    balanceShortCache.balance >= config.operationalTargetLamports
  ) {
    return balanceShortCache.balance;
  }

  let balance = await getWalletBalanceLamports(connection, keypair);
  balanceShortCache = { key: cacheKey, balance, atMs: now };

  const target = config.operationalTargetLamports;
  if (balance >= target) return balance;
  if (!config.autoAirdropDevnet) {
    throw new SolanaAnchorRpcError(
      "wallet_funding",
      formatAnchorFailureForPersistence("wallet_funding", ANCHOR_DEVNET_FUNDING_USER_MESSAGE),
    );
  }

  let lastErr: unknown;
  for (let round = 0; round < config.airdropMaxRounds && balance < target; round += 1) {
    if (round > 0) {
      const delayMs = Math.min(5000, 180 + round * 200);
      await sleep(delayMs);
    }
    try {
      const sig = await withRpcRetry(
        () => connection.requestAirdrop(keypair.publicKey, 1 * LAMPORTS_PER_SOL),
        { label: "requestAirdrop", maxAttempts: 3 },
      );
      await withRpcRetry(() => connection.confirmTransaction(sig, "confirmed"), {
        label: "confirmAirdrop",
        maxAttempts: 3,
      });
      balance = await getWalletBalanceLamports(connection, keypair);
      balanceShortCache = { key: cacheKey, balance, atMs: Date.now() };
      lastErr = undefined;
    } catch (e) {
      lastErr = e;
      if (isSolanaRpcRateLimited(e)) {
        throw new SolanaAnchorRpcError(
          "wallet_funding",
          formatAnchorFailureForPersistence("wallet_funding", SOLANA_RPC_RATE_LIMIT_USER_MESSAGE),
        );
      }
    }
  }

  if (balance >= target) return balance;

  if (isSolanaRpcRateLimited(lastErr)) {
    throw new SolanaAnchorRpcError(
      "wallet_funding",
      formatAnchorFailureForPersistence("wallet_funding", SOLANA_RPC_RATE_LIMIT_USER_MESSAGE),
    );
  }
  const tail = lastErr instanceof Error ? lastErr.message : lastErr != null ? String(lastErr) : "";
  if (/\b429\b|rate\s*limit|too many requests/i.test(tail)) {
    throw new SolanaAnchorRpcError(
      "wallet_funding",
      formatAnchorFailureForPersistence("wallet_funding", SOLANA_RPC_RATE_LIMIT_USER_MESSAGE),
    );
  }
  throw new SolanaAnchorRpcError(
    "wallet_funding",
    formatAnchorFailureForPersistence("wallet_funding", ANCHOR_DEVNET_FUNDING_USER_MESSAGE),
  );
}

function mapSendErrorToStep(err: unknown): string {
  const m = errText(err);
  if (isSolanaRpcRateLimited(err)) return "rpc_rate_limited_429";
  if (/blockhash|expired|timeout|timed out/i.test(m)) return "latest_blockhash_failed";
  return "send_transaction_failed";
}

async function confirmOrPending(params: {
  connection: Connection;
  signature: string;
  blockhash: string;
  lastValidBlockHeight: number;
}): Promise<void> {
  const { connection, signature, blockhash, lastValidBlockHeight } = params;
  try {
    await withRpcRetry(
      () =>
        connection.confirmTransaction(
          {
            signature,
            blockhash,
            lastValidBlockHeight,
          },
          "confirmed",
        ),
      { label: "confirmTransaction", maxAttempts: 3 },
    );
    return;
  } catch (first) {
    for (let i = 0; i < 5; i += 1) {
      await sleep(800 + i * 350);
      try {
        const st = await withRpcRetry(
          () => connection.getSignatureStatuses([signature], { searchTransactionHistory: true }),
          { label: "getSignatureStatuses", maxAttempts: 3 },
        );
        const v = st.value[0];
        if (v?.err) {
          throw new SolanaAnchorRpcError(
            "send_transaction_failed",
            formatAnchorFailureForPersistence(
              "send_transaction_failed",
              "Solana devnet transaction was rejected or failed on-chain.",
            ),
          );
        }
        if (v?.confirmationStatus === "confirmed" || v?.confirmationStatus === "finalized") {
          return;
        }
      } catch (e) {
        if (e instanceof SolanaAnchorRpcError) throw e;
        if (!isRetryableSolanaRpcError(e)) throw e;
      }
    }
    throw first;
  }
}

async function fetchOnChainSlot(connection: Connection, signature: string): Promise<string | null> {
  try {
    const tx = await withRpcRetry(
      () =>
        connection.getTransaction(signature, {
          commitment: "confirmed",
          maxSupportedTransactionVersion: 0,
        }),
      { label: "getTransaction", maxAttempts: 4 },
    );
    if (tx?.slot != null) return String(tx.slot);
  } catch {
    /* optional */
  }
  return null;
}

export async function submitSolanaDevnetMemo(params: {
  config: SolanaDevnetConfig;
  rootHash: string;
  proofCount: number;
  createdAtIso: string;
}): Promise<SolanaAnchorResult> {
  const t0 = Date.now();
  console.info(`[anchor] devnet memo: start root_hash=${params.rootHash} proof_count=${params.proofCount}`);
  const keypair = await loadOrCreateAnchorKeypair(params.config);
  if (ANCHOR_DEBUG) {
    const prov = detectSolanaRpcProvider(params.config.rpcUrl);
    console.info(`[anchor] Loaded wallet: ${keypair.publicKey.toBase58()}`);
    console.info(`[anchor] Connecting to: ${params.config.rpcUrl} provider=${prov.label}`);
  }
  const connection = getSharedDevnetConnection(params.config.rpcUrl);
  await ensureDevnetBalanceLamports(connection, keypair, params.config);
  console.info(`[anchor] devnet memo: wallet funded / balance check done in ${Date.now() - t0}ms`);

  const memoPayload = buildCanonicalMemoPayload(params);
  const memoData = Buffer.from(JSON.stringify(memoPayload), "utf8");
  const memoInstruction = new TransactionInstruction({
    programId: SOLANA_MEMO_PROGRAM_ID,
    keys: [{ pubkey: keypair.publicKey, isSigner: true, isWritable: false }],
    data: memoData,
  });
  const transaction = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: keypair.publicKey,
      toPubkey: keypair.publicKey,
      lamports: 0 * LAMPORTS_PER_SOL,
    }),
    memoInstruction,
  );

  const { blockhash, lastValidBlockHeight } = await getLatestBlockhashCached(connection, params.config.rpcUrl);
  transaction.recentBlockhash = blockhash;
  transaction.feePayer = keypair.publicKey;
  transaction.sign(keypair);

  let signature: string;
  try {
    console.info(`[anchor] devnet memo: sending transaction… (${Date.now() - t0}ms since start)`);
    signature = await withRpcRetry(
      () =>
        connection.sendRawTransaction(transaction.serialize(), {
          skipPreflight: false,
          maxRetries: 3,
        }),
      { label: "sendRawTransaction", maxAttempts: 3 },
    );
  } catch (e) {
    const step = mapSendErrorToStep(e);
    const human = displayMessageForAnchorFailureStep(step) ?? ANCHOR_DEVNET_TX_USER_MESSAGE;
    invalidateDevnetAnchorCaches(params.config.rpcUrl);
    throw new SolanaAnchorRpcError(step, formatAnchorFailureForPersistence(step, human));
  }

  invalidateDevnetAnchorCaches(params.config.rpcUrl);

  const explorerUrl = buildSolanaExplorerUrl(signature, params.config.explorerBaseUrl, params.config.cluster);

  try {
    await confirmOrPending({ connection, signature, blockhash, lastValidBlockHeight });
  } catch (err) {
    const slot = await fetchOnChainSlot(connection, signature).catch(() => null);
    throw new SolanaAnchorConfirmationPendingError({
      tx_signature: signature,
      explorer_url: explorerUrl,
      wallet_public_key: keypair.publicKey.toBase58(),
      memo_payload: memoPayload,
      anchored_at: new Date().toISOString(),
      last_error_message: errText(err),
      on_chain_slot: slot,
    });
  }

  const on_chain_slot = await fetchOnChainSlot(connection, signature);
  const confirmation_status = "confirmed";
  console.info(`[anchor] devnet memo: submit+confirm done in ${Date.now() - t0}ms tx=${signature}`);
  if (ANCHOR_DEBUG) {
    console.info(`[anchor] TX SIGNATURE: ${signature}`);
  }
  return {
    tx_signature: signature,
    wallet_public_key: keypair.publicKey.toBase58(),
    confirmation_status,
    explorer_url: explorerUrl,
    anchored_at: new Date().toISOString(),
    memo_payload: memoPayload,
    on_chain_slot,
  };
}

export async function ensureDevnetWallet(env: NodeJS.ProcessEnv = process.env): Promise<Keypair> {
  const config = resolveSolanaDevnetConfig(env);
  return loadOrCreateAnchorKeypair(config);
}

export async function ensureDevnetBalance(
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ lamports: number; publicKey: string }> {
  const config = resolveSolanaDevnetConfig(env);
  const connection = getSharedDevnetConnection(config.rpcUrl);
  const keypair = await loadOrCreateAnchorKeypair(config);
  const lamports = await ensureDevnetBalanceLamports(connection, keypair, config);
  return { lamports, publicKey: keypair.publicKey.toBase58() };
}

export function anchorProofBatchToSolanaDevnet(
  params: Parameters<typeof submitSolanaDevnetMemo>[0],
): ReturnType<typeof submitSolanaDevnetMemo> {
  return submitSolanaDevnetMemo(params);
}
