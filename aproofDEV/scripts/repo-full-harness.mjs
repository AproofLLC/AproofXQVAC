#!/usr/bin/env node
/**
 * Full repo gate: free dev ports → root `verify` (backend+frontend+integrity) → QVAC final harness.
 * Does not start a long-lived dev server.
 */
/* eslint-disable no-console */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function run(label, args) {
  console.log(`\n[repo-harness] ${label}`);
  const r = spawnSync("npm", args, { cwd: root, stdio: "inherit", shell: true });
  return r.status ?? 1;
}

let code = run("stop:stack (free ports)", ["run", "stop:stack"]);
if (code !== 0) {
  console.error("[repo-harness] stop:stack failed; fix port/process issues and retry.");
  process.exit(code);
}

code = run("verify (APROOF verify:all + frontend + integrity)", ["run", "verify"]);
if (code !== 0) {
  console.error("[repo-harness] verify failed.");
  process.exit(code);
}

code = run("QVAC harness (typecheck, QVAC tests, builds, LOGS.local)", ["run", "qvac:harness:verify"]);
if (code !== 0) {
  console.error("[repo-harness] qvac:harness:verify failed.");
  process.exit(code);
}

console.log("\n[repo-harness] All gates passed.");
console.log("  Start unified QVAC demo stack: npm run qvac:harness:dev");
console.log("  Start devnet-anchored interactive stack: npm run dev:stack");
process.exit(0);
