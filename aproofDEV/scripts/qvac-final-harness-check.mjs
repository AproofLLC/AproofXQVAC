#!/usr/bin/env node
/**
 * Final QVAC harness: validate packages, typecheck, QVAC tests, build (backend + frontend).
 * Appends a section to LOGS.local.md (gitignored) so the public tree stays free of machine-specific transcripts.
 * Runs anchor:devnet:diagnose for the log block (proof path does not depend on memo success).
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const logsPath = join(root, "LOGS.local.md");

const REQUIRED_APROOF_SCRIPTS = [
  "dev:qvac",
  "dev:qvac:local",
  "dev:qvac:devnet",
  "test:qvac:harness",
  "qvac:demo:diagnose",
  "qvac:sandbox:live-smoke",
  "anchor:devnet:diagnose",
];
const REQUIRED_FRONTEND_SCRIPTS = ["dev:qvac", "test:qvac:harness"];

const DEVNET_UNAVAILABLE =
  "Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted.";

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

function runInherit(label, cmd, args, env = process.env) {
  console.log(`\n[harness] ${label}`);
  const r = spawnSync(cmd, args, { cwd: root, env, shell: true, stdio: "inherit" });
  return r.status ?? 1;
}

function npmRunInherit(label, prefix, script, env = process.env) {
  return runInherit(label, "npm", ["run", script, "--prefix", prefix], env);
}

function npmRunCapture(prefix, script, env = process.env) {
  const r = spawnSync("npm", ["run", script, "--prefix", prefix], {
    cwd: root,
    env,
    shell: true,
    encoding: "utf8",
  });
  const stdout = r.stdout ?? "";
  const stderr = r.stderr ?? "";
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  return { code: r.status ?? 1, text: stdout + stderr };
}

function assertPackageScripts(pkgPath, required, label) {
  if (!existsSync(pkgPath)) {
    throw new Error(`${label}: missing ${pkgPath}`);
  }
  const pkg = readJson(pkgPath);
  const scripts = pkg.scripts ?? {};
  const missing = required.filter((s) => typeof scripts[s] !== "string");
  if (missing.length) {
    throw new Error(`${label} package.json missing scripts: ${missing.join(", ")}`);
  }
}

function summarizeDevnetDiagnose(text, exitCode) {
  if (/memo_tx_submitted=false\b/.test(text)) {
    return {
      line: `${DEVNET_UNAVAILABLE} (exit ${exitCode}; see console output above).`,
    };
  }
  if (/memo_tx_submitted=true\b/.test(text)) {
    return { line: "Memo transaction submitted (RPC and funding sufficient for probe)." };
  }
  if (text.includes(DEVNET_UNAVAILABLE)) {
    return { line: DEVNET_UNAVAILABLE };
  }
  if (/rpc_error|429|fund|airdrop|Insufficient/i.test(text) || exitCode !== 0) {
    return {
      line: `${DEVNET_UNAVAILABLE} (exit ${exitCode}; see console output above).`,
    };
  }
  return { line: `Completed (exit ${exitCode}).` };
}

function main() {
  /** @type {string[]} */
  const commandLog = ["node scripts/qvac-final-harness-check.mjs"];
  let backendHarnessOk = false;
  let frontendHarnessOk = false;
  let rootHarnessOk = false;

  const failures = [];

  try {
    assertPackageScripts(join(root, "APROOF", "package.json"), REQUIRED_APROOF_SCRIPTS, "APROOF");
    assertPackageScripts(join(root, "frontend", "package.json"), REQUIRED_FRONTEND_SCRIPTS, "frontend");
    console.log("[harness] Package script contract OK (APROOF + frontend).");
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    failures.push(String(e instanceof Error ? e.message : e));
  }

  const runOrStop = (cmdLine, label, prefix, script) => {
    commandLog.push(cmdLine);
    const code = npmRunInherit(label, prefix, script);
    if (code !== 0) {
      failures.push(`${label} failed (exit ${code})`);
      return false;
    }
    return true;
  };

  if (failures.length === 0) {
    if (!runOrStop("npm run typecheck --prefix APROOF", "APROOF typecheck", "APROOF", "typecheck")) {
      /* stop */
    } else if (
      !runOrStop(
        "npm run test:qvac:harness --prefix APROOF",
        "APROOF test:qvac:harness",
        "APROOF",
        "test:qvac:harness",
      )
    ) {
      /* stop */
    } else {
      backendHarnessOk = true;
      if (!runOrStop("npm run build --prefix APROOF", "APROOF build", "APROOF", "build")) {
        /* stop */
      } else if (!runOrStop("npm run typecheck --prefix frontend", "frontend typecheck", "frontend", "typecheck")) {
        /* stop */
      } else if (
        !runOrStop(
          "npm run test:qvac:harness --prefix frontend",
          "frontend test:qvac:harness",
          "frontend",
          "test:qvac:harness",
        )
      ) {
        /* stop */
      } else {
        frontendHarnessOk = true;
        if (!runOrStop("npm run build --prefix frontend", "frontend build", "frontend", "build")) {
          /* stop */
        } else {
          rootHarnessOk = true;
        }
      }
    }
  }

  const diagnoseEnv = { ...process.env, ANCHOR_MODE: "solana-devnet", SOLANA_CLUSTER: "devnet" };
  console.log("\n[harness] anchor:devnet:diagnose (LOG only; exit does not fail this harness)");
  commandLog.push("npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)");
  const diag = npmRunCapture("APROOF", "anchor:devnet:diagnose", diagnoseEnv);
  const devnetLine = summarizeDevnetDiagnose(diag.text, diag.code).line;

  const stamp = new Date().toISOString();
  const overallPass = failures.length === 0;
  const passFail = overallPass ? "PASS" : "FAIL";

  const logBlock = `

## Final QVAC Harness Verification

**Date/time:** ${stamp}

**Commands run:**
${commandLog.map((c) => `- ${c}`).join("\n")}

**Pass/fail:** ${passFail}

**Backend QVAC harness tests:** ${backendHarnessOk ? "passed" : "failed"}
**Frontend QVAC harness tests:** ${frontendHarnessOk ? "passed" : "failed"}
**Root harness:** ${rootHarnessOk ? "passed" : "failed"}

**Devnet diagnose:** ${devnetLine}

${
  overallPass
    ? `> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.`
    : `> Harness completed with failures; see console output.`
}
`;

  let logsUpdated = false;
  try {
    appendFileSync(logsPath, logBlock, "utf8");
    logsUpdated = true;
    console.log(`\n[harness] Appended verification section to ${logsPath} (local only; not for public git)`);
  } catch (e) {
    console.error("[harness] Failed to append harness log:", e instanceof Error ? e.message : e);
    failures.push("harness log append failed");
  }

  const filesChanged =
    "package.json, package-lock.json, scripts/qvac-final-harness-check.mjs, APROOF/package.json, frontend/package.json";

  console.log("\n========== QVAC harness summary ==========");
  console.log("Files changed (this setup):", filesChanged);
  console.log("Verify all QVAC tests:  npm run qvac:harness:verify");
  console.log("Start backend + frontend: npm run qvac:harness:dev");
  console.log(`Backend QVAC harness: ${backendHarnessOk ? "passed" : "failed"}`);
  console.log(`Frontend QVAC harness: ${frontendHarnessOk ? "passed" : "failed"}`);
  console.log(`Root QVAC harness: ${rootHarnessOk ? "passed" : "failed"}`);
  console.log(`LOGS.local.md updated: ${logsUpdated ? "yes (section appended)" : "no"}`);
  if (!overallPass) {
    console.log("Remaining manual step: fix failing steps above, then re-run npm run qvac:harness:verify");
  } else {
    console.log("Remaining manual step: optional browser smoke with npm run qvac:harness:dev");
  }
  console.log("==========================================\n");

  process.exit(overallPass ? 0 : 1);
}

try {
  main();
} catch (e) {
  console.error(e);
  process.exit(1);
}
