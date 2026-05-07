/**
 * Devnet-only: create a local keypair file (if missing) and fund via devnet airdrops to a target balance.
 * Uses @solana/web3.js plus Node fs/path only (no anchor coordinator). Never commits secrets.
 *
 * RPC: SOLANA_RPC_URL or default https://api.devnet.solana.com (CLI only — API anchoring still requires explicit SOLANA_RPC_URL).
 */
import "../config/load-env.js";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { existsSync } from "node:fs";
import { Connection, Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import {
  assertWalletCliClusterIsDevnet,
  keypairFromSecretKeyJson,
  parseWalletEnsureTargetLamports,
  resolveWalletCliRpcUrl,
  resolveWalletKeypairAbsolute,
} from "./solana-devnet-wallet-lib.js";

const MAX_AIRDROP_ROUNDS = 40;

function requireSolanaDevnetAnchorMode(env: NodeJS.ProcessEnv): void {
  const mode = env.ANCHOR_MODE?.trim().toLowerCase();
  if (mode !== "solana-devnet") {
    throw new Error(
      "ANCHOR_MODE_INVALID: set ANCHOR_MODE=solana-devnet (wallet-ensure is devnet anchor tooling only).",
    );
  }
}

async function loadOrCreateKeypair(keypairAbsolute: string): Promise<Keypair> {
  if (existsSync(keypairAbsolute)) {
    const raw = await readFile(keypairAbsolute, "utf8");
    const secret = keypairFromSecretKeyJson(raw);
    return Keypair.fromSecretKey(secret);
  }
  await mkdir(path.dirname(keypairAbsolute), { recursive: true });
  const kp = Keypair.generate();
  await writeFile(keypairAbsolute, JSON.stringify(Array.from(kp.secretKey)), "utf8");
  try {
    await chmod(keypairAbsolute, 0o600);
  } catch {
    /* best effort (e.g. Windows) */
  }
  console.info(`[wallet-ensure] Created devnet keypair at: ${keypairAbsolute}`);
  return kp;
}

async function getBalanceLamports(connection: Connection, kp: Keypair): Promise<number> {
  return connection.getBalance(kp.publicKey, "confirmed");
}

async function airdropAtLeast(
  connection: Connection,
  kp: Keypair,
  lamportsRequested: number,
): Promise<void> {
  const sig = await connection.requestAirdrop(kp.publicKey, lamportsRequested);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const conf = await connection.confirmTransaction(
    { signature: sig, blockhash, lastValidBlockHeight },
    "confirmed",
  );
  if (conf.value.err) {
    throw new Error(`Airdrop confirmation failed: ${JSON.stringify(conf.value.err)}`);
  }
}

function airdropAmountForShortfall(shortfallLamports: number): number {
  if (shortfallLamports <= 0) return 0;
  const cap = 2 * LAMPORTS_PER_SOL;
  return Math.min(cap, Math.max(LAMPORTS_PER_SOL, shortfallLamports));
}

async function main() {
  requireSolanaDevnetAnchorMode(process.env);
  assertWalletCliClusterIsDevnet(process.env.SOLANA_CLUSTER);

  const cwd = process.cwd();
  const rpcUrl = resolveWalletCliRpcUrl(process.env);
  const keypairAbsolute = resolveWalletKeypairAbsolute(cwd, process.env);
  const targetLamports = parseWalletEnsureTargetLamports(process.env);

  const kp = await loadOrCreateKeypair(keypairAbsolute);
  const connection = new Connection(rpcUrl, "confirmed");

  let balance = await getBalanceLamports(connection, kp);
  console.log(`cluster=devnet`);
  console.log(`rpc_url=${rpcUrl}`);
  console.log(`wallet_public_key=${kp.publicKey.toBase58()}`);
  console.log(`keypair_path=${keypairAbsolute}`);
  console.log(`target_lamports=${targetLamports}`);
  console.log(`balance_lamports_initial=${balance}`);

  let rounds = 0;
  while (balance < targetLamports && rounds < MAX_AIRDROP_ROUNDS) {
    const shortfall = targetLamports - balance;
    const ask = airdropAmountForShortfall(shortfall);
    if (ask <= 0) break;
    rounds += 1;
    console.info(`[wallet-ensure] Airdrop round ${rounds}: requesting ${ask} lamports…`);
    await airdropAtLeast(connection, kp, ask);
    balance = await getBalanceLamports(connection, kp);
    console.log(`balance_lamports_after_airdrop_${rounds}=${balance}`);
  }

  const sol = balance / LAMPORTS_PER_SOL;
  console.log(`balance_lamports_final=${balance}`);
  console.log(`balance_sol_final=${sol}`);

  if (balance < targetLamports) {
    console.error(
      `[wallet-ensure] Balance still below target after ${rounds} airdrop attempt(s). Fund manually or retry with a reliable devnet RPC.`,
    );
    process.exit(1);
  }
}

main().catch((error) => {
  const msg = error instanceof Error ? error.message : String(error);
  console.error(msg);
  process.exit(1);
});
