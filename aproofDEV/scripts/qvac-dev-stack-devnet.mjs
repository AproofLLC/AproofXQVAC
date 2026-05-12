#!/usr/bin/env node
/**
 * Back-compat entry: same as `qvac-dev-stack.mjs` (devnet anchoring is the default QVAC stack).
 */
/* eslint-disable no-console */

if (!process.env.SOLANA_RPC_URL?.trim()) {
  process.env.SOLANA_RPC_URL = "https://api.devnet.solana.com";
}

await import("./qvac-dev-stack.mjs");
