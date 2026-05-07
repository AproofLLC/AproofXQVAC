#!/usr/bin/env node
/**
 * QVAC local demo stack: backend `dev:qvac` → health wait → frontend `dev:qvac` → proxy checks.
 * Prefer this over starting API or Vite alone so the browser always goes through the Vite proxy with matching env.
 */
/* eslint-disable no-console */

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkBackend,
  checkFrontend,
  checkProxy,
  waitForHealthy,
  APP_PROOFS_URL,
  resolveBackendPort,
} from "./stack-health.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const aproofDir = path.join(root, "APROOF");
const frontendDir = path.join(root, "frontend");

/** @type {import('node:child_process').ChildProcess | null} */
let apiChild = null;
/** @type {import('node:child_process').ChildProcess | null} */
let uiChild = null;
let ready = false;

function spawnNpmScript(cwd, script, label, envOverrides = {}) {
  const child = spawn("npm", ["run", script], {
    cwd,
    stdio: "inherit",
    shell: true,
    env: { ...process.env, ...envOverrides },
  });
  child.on("error", (err) => {
    console.error(`[qvac:stack] ${label} failed to spawn:`, err.message);
  });
  return child;
}

function killChildren() {
  try {
    if (apiChild && !apiChild.killed) apiChild.kill("SIGTERM");
  } catch {
    /* ignore */
  }
  try {
    if (uiChild && !uiChild.killed) uiChild.kill("SIGTERM");
  } catch {
    /* ignore */
  }
}

function onFatal(message, hint) {
  console.error(`\n[qvac:stack] FAILED — ${message}`);
  if (hint) console.error(`  ${hint}`);
  killChildren();
  process.exit(1);
}

async function main() {
  const apiPort = resolveBackendPort(process.env);
  console.log(
    `\n  QVAC demo stack — backend dev:qvac :${apiPort} + frontend dev:qvac (Vite :5173, proxy only in browser).\n`,
  );

  apiChild = spawnNpmScript(aproofDir, "dev:qvac", "api", {
    /** Explicit local sandbox demo — overrides inherited `.env` devnet vars. */
    APROOF_QVAC_DEMO_MODE: "local",
    ANCHOR_MODE: "mock",
    APROOF_REQUIRE_DEVNET_FOR_DEMO: "0",
  });
  apiChild.on("exit", (code, signal) => {
    if (ready) {
      console.error(`\n[qvac:stack] API process ended (${signal || `code ${code}`}). Stopping UI…`);
      killChildren();
      process.exit(code ?? 1);
    } else if (code !== 0 && code !== null) {
      onFatal("API exited before the stack became ready.", "Check APROOF logs above. Try: npm run stop:stack");
    }
  });

  const w1 = await waitForHealthy(async () => checkBackend());
  if (!w1.ok || !w1.last?.ok) {
    console.log("  Backend:   FAIL");
    onFatal(
      `backend did not become healthy on :${apiPort} within the timeout.`,
      `Ensure port ${apiPort} is free: npm run stop:stack`,
    );
  }
  console.log("  Backend:   OK");

  uiChild = spawnNpmScript(frontendDir, "dev:qvac", "ui", {
    VITE_API_PROXY_TARGET: `http://127.0.0.1:${apiPort}`,
    VITE_STRICT_API_PROXY: "1",
  });
  uiChild.on("exit", (code, signal) => {
    if (ready) {
      console.error(`\n[qvac:stack] UI process ended (${signal || `code ${code}`}). Stopping API…`);
      killChildren();
      process.exit(code ?? 1);
    } else if (code !== 0 && code !== null) {
      onFatal("frontend exited before the stack became ready.", "Check frontend/vite logs above.");
    }
  });

  const w2 = await waitForHealthy(async () => checkFrontend());
  if (!w2.ok || !w2.last?.ok) {
    console.log("  Frontend:  FAIL");
    onFatal("Vite did not become reachable on :5173 within the timeout.", "Check frontend/vite logs above.");
  }
  console.log("  Frontend:  OK");

  const w3 = await waitForHealthy(async () => checkProxy());
  if (!w3.ok || !w3.last?.ok) {
    console.log("  Proxy:     FAIL");
    onFatal(
      "/health via the Vite proxy did not match backend health.",
      "Confirm VITE_API_PROXY_TARGET and APROOF_PORT both point to the same API port (default 3000).",
    );
  }
  console.log("  Proxy:     OK");

  ready = true;
  console.log(`\n  QVAC app ready at: ${APP_PROOFS_URL}`);
  console.log(
    "  Anchoring: local sandbox only (APROOF_QVAC_DEMO_MODE=local, ANCHOR_MODE=mock). Solana devnet chain: npm run qvac:harness:devnet.",
  );
  console.log("  Stop: Ctrl+C here, or: npm run stop:stack\n");

  await new Promise(() => {});
}

function shutdown() {
  killChildren();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

main().catch((e) => {
  console.error(e);
  killChildren();
  process.exit(1);
});
