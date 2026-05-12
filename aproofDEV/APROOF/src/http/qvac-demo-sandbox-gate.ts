import { and, eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { subjects } from "../db/schema/index.js";
import { QVAC_SANDBOX_SUBJECT_ID, QVAC_SANDBOX_TEMPLATE } from "./sandbox-scenario-runner.js";
import { apiErrorEnvelope } from "./api-error-envelope.js";
import { resolveAnchorMode, resolveSolanaDevnetConfig } from "../anchor/solana-devnet-anchor.js";
import { resolveQvacDemoMode } from "../qvac/qvac-demo-mode-env.js";

export type { QvacDemoMode, EffectiveQvacAnchorMode } from "../qvac/qvac-demo-mode-env.js";
export { resolveQvacDemoMode, resolveEffectiveQvacAnchorMode } from "../qvac/qvac-demo-mode-env.js";

export function peekSandboxTemplateFromBody(body: unknown): string {
  const b = body as Record<string, unknown> | null | undefined;
  const t = b?.template;
  return typeof t === "string" ? t.trim() : "";
}

export async function sandboxEnvironmentIsQvacOnly(
  db: Db,
  organizationId: string,
  environmentId: string,
): Promise<boolean> {
  const rows = await db
    .select({ externalKey: subjects.externalKey })
    .from(subjects)
    .where(and(eq(subjects.organizationId, organizationId), eq(subjects.environmentId, environmentId)));
  if (rows.length === 0) return false;
  return rows.every((r) => r.externalKey === QVAC_SANDBOX_SUBJECT_ID);
}

/**
 * Legacy guard: when APROOF_REQUIRE_DEVNET_FOR_DEMO is not "0", require solana-devnet + valid Solana env.
 * QVAC bypass paths call this only when the request is not eligible for local QVAC demo mode.
 */
export function requireDevnetForSandboxDemo(reply: {
  status: (code: number) => { send: (body: unknown) => unknown };
}): boolean {
  const guardEnabled = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO !== "0";
  if (!guardEnabled) return true;
  if (resolveAnchorMode(process.env) !== "solana-devnet") {
    reply
      .status(412)
      .send(
        apiErrorEnvelope(
          "DEMO_REQUIRES_DEVNET",
          "Sandbox demo requires ANCHOR_MODE=solana-devnet with valid Solana Devnet configuration.",
        ),
      );
    return false;
  }
  try {
    resolveSolanaDevnetConfig(process.env);
    return true;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    reply
      .status(412)
      .send(
        apiErrorEnvelope("DEMO_REQUIRES_DEVNET", "Sandbox demo requires valid Solana Devnet configuration.", {
          detail: msg,
        }),
      );
    return false;
  }
}

type SandboxDevnetGateSpec =
  | { kind: "session"; body: unknown }
  | { kind: "reset"; body: unknown }
  | { kind: "demo-state"; organizationId: string; environmentId: string };

/**
 * When APROOF_QVAC_DEMO_MODE=local and ANCHOR_MODE is not devnet, QVAC-only sandbox traffic can skip the
 * legacy devnet guard so local demos work without live RPC. If ANCHOR_MODE=solana-devnet, startup/coordinator
 * readiness and failure handling remain devnet-only: there is no sandbox success fallback.
 * When APROOF_QVAC_DEMO_MODE=devnet, all sandbox routes use the standard devnet guard if REQUIRE is on.
 */
export async function assertSandboxDevnetGate(
  db: Db,
  reply: { status: (code: number) => { send: (body: unknown) => unknown } },
  spec: SandboxDevnetGateSpec,
): Promise<boolean> {
  if (process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO === "0") return true;
  if (resolveQvacDemoMode() === "devnet") {
    return requireDevnetForSandboxDemo(reply);
  }
  if (spec.kind === "session") {
    if (peekSandboxTemplateFromBody(spec.body) === QVAC_SANDBOX_TEMPLATE) return true;
    return requireDevnetForSandboxDemo(reply);
  }
  if (spec.kind === "reset") {
    if (peekSandboxTemplateFromBody(spec.body) === QVAC_SANDBOX_TEMPLATE) return true;
    return requireDevnetForSandboxDemo(reply);
  }
  if (await sandboxEnvironmentIsQvacOnly(db, spec.organizationId, spec.environmentId)) return true;
  return requireDevnetForSandboxDemo(reply);
}
