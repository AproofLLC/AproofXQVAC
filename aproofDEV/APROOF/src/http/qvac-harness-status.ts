import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { subjects } from "../db/schema/index.js";
import { resolveListenPortFromEnv } from "../config/runtime-env.js";
import { QVAC_SANDBOX_BASELINE } from "../qvac/qvac-sandbox-baseline.js";
import {
  QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY,
  isQvacSandboxSubject,
} from "../qvac/qvac-sandbox-constants.js";
import { resolveAnchorMode, resolveSolanaDevnetConfig } from "../anchor/solana-devnet-anchor.js";
import { extractSessionToken, resolveSession } from "./auth-session.js";
import { QVAC_SANDBOX_TEMPLATE } from "./sandbox-scenario-runner.js";
import { listBaselinesForSubject } from "./baselines-service.js";
import { resolveQvacDemoMode } from "./qvac-demo-sandbox-gate.js";
import { resolveEffectiveQvacAnchorMode } from "../qvac/qvac-demo-mode-env.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

function readPackageJsonDeps(): Record<string, string> {
  try {
    const raw = readFileSync(join(__dirname, "../../package.json"), "utf8");
    const pkg = JSON.parse(raw) as { dependencies?: Record<string, string> };
    return pkg.dependencies ?? {};
  } catch {
    return {};
  }
}

function safeWalletBasename(): string {
  const p = process.env.SOLANA_KEYPAIR_PATH?.trim();
  if (!p) return "";
  const base = p.split(/[/\\]/).pop();
  return base ?? "";
}

function harnessAnchorBucket(): "sandbox" | "devnet-ready" | "devnet-unavailable" {
  const mode = resolveAnchorMode(process.env);
  if (mode !== "solana-devnet") return "sandbox";
  try {
    resolveSolanaDevnetConfig(process.env);
    return "devnet-ready";
  } catch {
    return "devnet-unavailable";
  }
}

export type QvacHarnessStatusResponse = {
  ok: boolean;
  backend: {
    health: true;
    port: number;
    env: {
      APROOF_QVAC_DEMO_MODE: string;
      APROOF_REQUIRE_DEVNET_FOR_DEMO: string;
      ANCHOR_MODE: string;
      APROOF_DB_MODE: string;
      EFFECTIVE_QVAC_ANCHOR_MODE: string;
    };
  };
  routes: {
    sandbox_session: boolean;
    sandbox_reset: boolean;
    qvac_status: boolean;
    qvac_demo_diagnose: boolean;
    qvac_harness_status: boolean;
    qvac_anchor_diagnostics: boolean;
  };
  qvac: {
    subject_external_key: string;
    template: string;
    sdk_installed: boolean;
    baseline_id: string;
    all_seven_angles_present: boolean;
  };
  actions: {
    clean_proof: "available" | "unavailable";
    failure_proof: "available" | "unavailable";
    prepare_only: "available" | "unavailable";
    runtime_upgrade: "available" | "unavailable";
  };
  session: {
    required: true;
    current_request_has_session: boolean;
    message: string;
  };
  anchor: {
    mode: string;
    devnet_required_for_qvac: boolean;
    rpc_url_set: boolean;
    wallet_path: string;
    status: "sandbox" | "devnet-ready" | "devnet-unavailable";
  };
};

export async function buildQvacHarnessStatusResponse(
  db: Db,
  request: { headers: Record<string, unknown> },
): Promise<QvacHarnessStatusResponse> {
  const { port } = resolveListenPortFromEnv();
  const deps = readPackageJsonDeps();
  const sdk_installed = Boolean(deps["@qvac/sdk"]);
  const qvac_demo_mode = resolveQvacDemoMode();
  const cookie = typeof request.headers.cookie === "string" ? request.headers.cookie : undefined;
  const token = extractSessionToken(cookie);
  const session = await resolveSession(db, token);
  const current_request_has_session = Boolean(session);

  let all_seven = false;
  if (session) {
    const row = await db
      .select({ id: subjects.id, externalKey: subjects.externalKey })
      .from(subjects)
      .where(
        and(
          eq(subjects.organizationId, session.organization_id),
          eq(subjects.environmentId, session.environment_id),
          eq(subjects.externalKey, QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY),
        ),
      )
      .limit(1);
    const sub = row[0];
    if (sub && isQvacSandboxSubject(sub.externalKey, sub.id, session.environment_id)) {
      const listed = await listBaselinesForSubject(db, {
        subjectId: sub.id,
        organizationId: session.organization_id,
        environmentId: session.environment_id,
      });
      all_seven = listed.baselines.length >= 7;
    }
  }

  const devnet_required_for_qvac =
    qvac_demo_mode === "devnet" && process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO !== "0";

  const anchorMode = resolveAnchorMode(process.env);
  const anchorStatus = harnessAnchorBucket();

  let actions: QvacHarnessStatusResponse["actions"] = {
    clean_proof: "available",
    failure_proof: "available",
    prepare_only: "available",
    runtime_upgrade: "available",
  };
  if (devnet_required_for_qvac && anchorStatus !== "devnet-ready") {
    actions = {
      clean_proof: "unavailable",
      failure_proof: "unavailable",
      prepare_only: "unavailable",
      runtime_upgrade: "unavailable",
    };
  }

  const sessionMessage = current_request_has_session
    ? "aproof_session is present for this request."
    : "No valid aproof_session — start POST /sandbox/session or sign in before /sandbox/reset.";

  const ok = sdk_installed && (!devnet_required_for_qvac || anchorStatus === "devnet-ready");

  return {
    ok,
    backend: {
      health: true,
      port,
      env: {
        APROOF_QVAC_DEMO_MODE: process.env.APROOF_QVAC_DEMO_MODE ?? "(unset, default local)",
        APROOF_REQUIRE_DEVNET_FOR_DEMO: process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO ?? "(unset)",
        ANCHOR_MODE: process.env.ANCHOR_MODE ?? "(unset)",
        APROOF_DB_MODE: process.env.APROOF_DB_MODE ?? "(unset)",
        EFFECTIVE_QVAC_ANCHOR_MODE: resolveEffectiveQvacAnchorMode(),
      },
    },
    routes: {
      sandbox_session: true,
      sandbox_reset: true,
      qvac_status: true,
      qvac_demo_diagnose: true,
      qvac_harness_status: true,
      qvac_anchor_diagnostics: true,
    },
    qvac: {
      subject_external_key: QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY,
      template: QVAC_SANDBOX_TEMPLATE,
      sdk_installed,
      baseline_id: QVAC_SANDBOX_BASELINE.baseline_id,
      all_seven_angles_present: all_seven,
    },
    actions,
    session: {
      required: true,
      current_request_has_session,
      message: sessionMessage,
    },
    anchor: {
      mode: anchorMode,
      devnet_required_for_qvac: devnet_required_for_qvac,
      rpc_url_set: Boolean(process.env.SOLANA_RPC_URL?.trim()),
      wallet_path: safeWalletBasename(),
      status: anchorStatus,
    },
  };
}
