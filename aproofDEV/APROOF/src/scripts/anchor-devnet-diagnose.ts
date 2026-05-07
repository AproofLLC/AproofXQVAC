import "../config/load-env.js";
import { Connection } from "@solana/web3.js";
import {
  ANCHOR_DEVNET_FUNDING_USER_MESSAGE,
  getWalletBalanceLamports,
  loadOrCreateAnchorKeypair,
  resolveAnchorMode,
  resolveSolanaDevnetConfig,
  submitSolanaDevnetMemo,
} from "../anchor/solana-devnet-anchor.js";

export async function anchorDevnetDiagnoseMain(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  let rpcObserved429 = false;
  const note429 = (msg: string) => {
    if (/429|Too Many Requests/i.test(msg)) rpcObserved429 = true;
  };

  const mode = resolveAnchorMode(env);
  console.log(`ANCHOR_MODE=${mode}`);
  console.log(`APROOF_REQUIRE_DEVNET_FOR_DEMO=${env.APROOF_REQUIRE_DEVNET_FOR_DEMO ?? "(unset)"}`);
  console.log(`SOLANA_CLUSTER=${env.SOLANA_CLUSTER ?? "(unset, default devnet)"}`);
  console.log(`SOLANA_RPC_URL=${env.SOLANA_RPC_URL ?? "(unset, cluster default)"}`);
  console.log(`SOLANA_AUTO_AIRDROP_DEVNET=${env.SOLANA_AUTO_AIRDROP_DEVNET ?? "(unset)"}`);
  console.log(`SOLANA_KEYPAIR_PATH=${env.SOLANA_KEYPAIR_PATH ?? "(unset)"}`);

  if (mode !== "solana-devnet") {
    console.log(
      "\nOn-chain memo probe skipped: set ANCHOR_MODE=solana-devnet to exercise devnet RPC, wallet, and memo submission.",
    );
    return;
  }

  let config;
  try {
    config = resolveSolanaDevnetConfig(env);
  } catch (e) {
    console.error(`\n${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
    return;
  }

  console.log(`\nresolved_rpc_url=${config.rpcUrl}`);
  console.log(`resolved_wallet_path=${config.keypairPathAbsolute}`);
  console.log(`min_balance_lamports=${config.minBalanceLamports}`);
  console.log(`auto_airdrop_devnet=${config.autoAirdropDevnet}`);

  const connection = new Connection(config.rpcUrl, "confirmed");
  let kp;
  try {
    kp = await loadOrCreateAnchorKeypair(config);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
    return;
  }
  console.log(`wallet_public_key=${kp.publicKey.toBase58()}`);

  let balance: number;
  try {
    balance = await getWalletBalanceLamports(connection, kp);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    note429(msg);
    console.log(`balance_lamports=(rpc_error) ${msg}`);
    console.log(`rpc_observed_429=${rpcObserved429}`);
    console.log(`\n${ANCHOR_DEVNET_FUNDING_USER_MESSAGE}`);
    return;
  }
  console.log(`balance_lamports=${balance}`);

  const funded = balance >= config.minBalanceLamports;
  console.log(`funding_meets_minimum=${funded}`);
  console.log(`funding_available=${funded || config.autoAirdropDevnet}`);

  console.log("\n--- memo tx probe (real devnet RPC + wallet; success is never fabricated) ---");
  try {
    const r = await submitSolanaDevnetMemo({
      config,
      rootHash: `diagnose_probe_${new Date().toISOString()}`,
      proofCount: 0,
      createdAtIso: new Date().toISOString(),
    });
    console.log("memo_tx_submitted=true");
    console.log(`tx_signature=${r.tx_signature}`);
    console.log(`explorer_url=${r.explorer_url}`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    note429(msg);
    console.log("memo_tx_submitted=false");
    console.log(`error=${msg}`);
    if (msg === ANCHOR_DEVNET_FUNDING_USER_MESSAGE || /429|airdrop|fund/i.test(msg)) {
      console.log(`\n${ANCHOR_DEVNET_FUNDING_USER_MESSAGE}`);
    }
  }
  console.log(`rpc_observed_429=${rpcObserved429}`);
  if (rpcObserved429) {
    console.log(ANCHOR_DEVNET_FUNDING_USER_MESSAGE);
  }
}

const isCliEntry = process.argv.some((arg) => arg.endsWith("anchor-devnet-diagnose.ts"));
if (isCliEntry) {
  void anchorDevnetDiagnoseMain().catch((e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  });
}
