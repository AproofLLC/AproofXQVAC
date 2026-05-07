/**
 * Devnet-only: print balance for the same local keypair path as wallet-ensure.
 * Uses @solana/web3.js plus Node fs. Does not create a keypair.
 */
import "../config/load-env.js";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { Connection, Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import {
  assertWalletCliClusterIsDevnet,
  keypairFromSecretKeyJson,
  resolveWalletCliRpcUrl,
  resolveWalletKeypairAbsolute,
} from "./solana-devnet-wallet-lib.js";

function requireSolanaDevnetAnchorMode(env: NodeJS.ProcessEnv): void {
  const mode = env.ANCHOR_MODE?.trim().toLowerCase();
  if (mode !== "solana-devnet") {
    throw new Error("ANCHOR_MODE_INVALID: requires ANCHOR_MODE=solana-devnet");
  }
}

async function main() {
  requireSolanaDevnetAnchorMode(process.env);
  assertWalletCliClusterIsDevnet(process.env.SOLANA_CLUSTER);

  const keypairAbsolute = resolveWalletKeypairAbsolute(process.cwd(), process.env);
  if (!existsSync(keypairAbsolute)) {
    console.error(
      `No keypair file at ${keypairAbsolute}. Run: npm run solana:devnet:wallet:ensure\n` +
        `(Creates .local/solana/anchor-devnet.json under APROOF when SOLANA_KEYPAIR_PATH is unset.)`,
    );
    process.exit(1);
  }

  const raw = await readFile(keypairAbsolute, "utf8");
  const kp = Keypair.fromSecretKey(keypairFromSecretKeyJson(raw));
  const rpcUrl = resolveWalletCliRpcUrl(process.env);
  const connection = new Connection(rpcUrl, "confirmed");
  const lamports = await connection.getBalance(kp.publicKey, "confirmed");
  const sol = lamports / LAMPORTS_PER_SOL;

  console.log(`cluster=devnet`);
  console.log(`wallet_public_key=${kp.publicKey.toBase58()}`);
  console.log(`keypair_path=${keypairAbsolute}`);
  console.log(`balance_lamports=${lamports}`);
  console.log(`balance_sol=${sol}`);
}

main().catch((error) => {
  const msg = error instanceof Error ? error.message : String(error);
  console.error(msg);
  process.exit(1);
});
