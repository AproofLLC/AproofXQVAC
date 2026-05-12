#!/usr/bin/env node
/* eslint-disable no-console */
import { spawn } from "node:child_process";

function run(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      shell: true,
      ...options,
    });
    child.on("exit", (code) => resolve(code ?? 1));
    child.on("error", () => resolve(1));
  });
}

async function main() {
  const profile = (process.argv[2] ?? "devnet").trim().toLowerCase();
  const skipStop = process.argv.includes("--skip-stop");
  const skipDevnetSmoke = process.argv.includes("--skip-devnet-smoke");

  if (profile !== "devnet") {
    console.error("[dev:stack:profile] Invalid profile. This repo enforces: devnet");
    process.exit(1);
  }

  if (!skipStop) {
    const stopped = await run("npm", ["run", "stop:stack"]);
    if (stopped !== 0) {
      console.error("[dev:stack:profile] Failed to stop current stack.");
      process.exit(stopped);
    }
  }

  const env = { ...process.env };
  env.ANCHOR_MODE = "solana-devnet";
  env.SOLANA_CLUSTER = "devnet";
  env.APROOF_QVAC_DEMO_MODE = "devnet";
  env.APROOF_PORT = env.APROOF_PORT?.trim() || "3000";
  env.APROOF_DB_MODE = env.APROOF_DB_MODE?.trim() || "pglite";
  env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "1";
  if (!env.SOLANA_RPC_URL?.trim() && !env.SOLANA_DEVNET_RPC_URL?.trim()) {
    env.SOLANA_RPC_URL = "https://api.devnet.solana.com";
  }
  if (env.SOLANA_AUTO_AIRDROP_DEVNET === undefined || env.SOLANA_AUTO_AIRDROP_DEVNET === "") {
    env.SOLANA_AUTO_AIRDROP_DEVNET = "true";
  }
  if (env.SOLANA_AUTOCREATE_DEVNET_WALLET === undefined || env.SOLANA_AUTOCREATE_DEVNET_WALLET === "") {
    env.SOLANA_AUTOCREATE_DEVNET_WALLET = "true";
  }
  if (!env.SOLANA_TARGET_BALANCE_SOL?.trim()) {
    env.SOLANA_TARGET_BALANCE_SOL = "1";
  }
  console.log("[dev:stack:profile] Starting devnet-secure profile (ANCHOR_MODE=solana-devnet, QVAC demo=devnet).");
  if (skipDevnetSmoke) {
    console.warn(
      "[dev:stack:profile] Skipping Devnet preflight (--skip-devnet-smoke). Solana RPC may still be used at runtime.",
    );
  } else {
    console.log("[dev:stack:profile] Running Devnet preflight smoke before stack startup...");
    const smoke = await run("npm", ["run", "anchor:devnet:smoke", "--prefix", "APROOF"], { env });
    if (smoke !== 0) {
      console.error("[dev:stack:profile] Devnet preflight failed. Stack not started.");
      console.error(
        "[dev:stack:profile] Hint: if public RPC returns 429, set SOLANA_RPC_URL to your provider or pass --skip-devnet-smoke.",
      );
      process.exit(smoke);
    }
  }

  const started = await run("node", ["scripts/dev-stack-supervised.mjs"], { env });
  process.exit(started);
}

main().catch(() => process.exit(1));
