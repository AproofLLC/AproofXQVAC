import { resolveListenPortFromEnv } from "../config/runtime-env.js";
import type { Db } from "../db/client.js";
import { and, eq } from "drizzle-orm";
import { subjects } from "../db/schema/index.js";
import { QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY } from "../qvac/qvac-sandbox-constants.js";
import { extractSessionToken, resolveSession } from "./auth-session.js";
import { resolveAnchorMode, resolveSolanaDevnetConfig } from "../anchor/solana-devnet-anchor.js";
import { resolveQvacDemoMode } from "./qvac-demo-sandbox-gate.js";
import type { QvacDemoMode } from "../qvac/qvac-demo-mode-env.js";

const EXPECTED_QVAC_ACTIONS = ["clean_proof", "failure_proof", "prepare_only"] as const;

export type QvacDemoDiagnoseResponse = {
  ok: boolean;
  qvac_demo_mode: QvacDemoMode;
  backend_port: number | string;
  qvac_subject: { external_key: string; exists: boolean };
  sandbox_routes: { session_registered: true; reset_registered: true };
  anchor: {
    mode: string | null;
    cluster: string | null;
    rpc_url_set: boolean;
    wallet_path: string | null;
    devnet_required: boolean;
    diagnosis: string;
  };
  expected_actions: string[];
};

export async function buildQvacDemoDiagnoseResponse(
  db: Db,
  request: { headers: Record<string, unknown> },
): Promise<QvacDemoDiagnoseResponse> {
  const qvac_demo_mode = resolveQvacDemoMode();
  const cookie = typeof request.headers.cookie === "string" ? request.headers.cookie : undefined;
  const token = extractSessionToken(cookie);
  const session = await resolveSession(db, token);

  let exists = false;
  if (session) {
    const rows = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(
        and(
          eq(subjects.organizationId, session.organization_id),
          eq(subjects.environmentId, session.environment_id),
          eq(subjects.externalKey, QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY),
        ),
      )
      .limit(1);
    exists = rows.length > 0;
  }

  const anchorMode = resolveAnchorMode(process.env);
  const cluster = process.env.SOLANA_CLUSTER?.trim() || null;
  const rpc_url_set = Boolean(process.env.SOLANA_RPC_URL?.trim() || process.env.SOLANA_DEVNET_RPC_URL?.trim());
  const wallet_path = process.env.SOLANA_KEYPAIR_PATH?.trim() || null;

  const devnet_required =
    qvac_demo_mode === "devnet" && process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO !== "0";

  const diagnosisParts: string[] = [];
  let ok = true;

  if (qvac_demo_mode === "devnet") {
    if (anchorMode !== "solana-devnet") {
      ok = false;
      diagnosisParts.push("APROOF_QVAC_DEMO_MODE=devnet requires ANCHOR_MODE=solana-devnet.");
    } else {
      try {
        resolveSolanaDevnetConfig(process.env);
        diagnosisParts.push("Solana devnet configuration parses. Run npm run anchor:devnet:diagnose for live RPC/memo checks.");
      } catch (e) {
        ok = false;
        diagnosisParts.push(e instanceof Error ? e.message : String(e));
      }
    }
  } else {
    diagnosisParts.push(
      "Local QVAC demo: template qvac_sandbox_demo uses sandbox/mock anchoring unless ANCHOR_MODE=solana-devnet; when ANCHOR_MODE=solana-devnet, real devnet anchoring wins.",
    );
    if (!session) {
      diagnosisParts.push("No aproof_session cookie: qvac_subject.exists is false until POST /sandbox/session.");
    } else if (!exists) {
      diagnosisParts.push("Session valid but QVAC subject row not found yet in this environment.");
    }
  }

  return {
    ok,
    qvac_demo_mode,
    backend_port: resolveListenPortFromEnv(process.env).port,
    qvac_subject: {
      external_key: QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY,
      exists,
    },
    sandbox_routes: { session_registered: true, reset_registered: true },
    anchor: {
      mode: anchorMode,
      cluster,
      rpc_url_set,
      wallet_path,
      devnet_required,
      diagnosis: diagnosisParts.join(" "),
    },
    expected_actions: [...EXPECTED_QVAC_ACTIONS],
  };
}
