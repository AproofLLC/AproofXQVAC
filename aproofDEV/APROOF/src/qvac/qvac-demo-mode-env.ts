import { resolveAnchorMode } from "../anchor/solana-devnet-anchor.js";
import { isQvacSandboxSubject, type QvacSandboxSubjectHints } from "./qvac-sandbox-constants.js";

export type QvacDemoMode = "local" | "devnet" | "sandbox";

/**
 * QVAC integration / UI: which anchor *presentation* and QVAC demo transport policy apply.
 *
 * - `APROOF_QVAC_DEMO_MODE=devnet` → `solana_devnet` (real chain for the QVAC devnet demo).
 * - `local`, `sandbox`, unset, or any other non-devnet value → `local_sandbox` (no public RPC).
 *
 * `ANCHOR_MODE=solana-devnet` alone does not switch the QVAC demo to devnet; it only affects
 * non–QVAC-sandbox subjects via {@link resolveCoordinatorEffectiveAnchorMode}.
 */
export type EffectiveQvacAnchorMode = "local_sandbox" | "solana_devnet";

export function resolveEffectiveQvacAnchorMode(env: NodeJS.ProcessEnv = process.env): EffectiveQvacAnchorMode {
  const rawDemo = env.APROOF_QVAC_DEMO_MODE?.trim().toLowerCase();
  if (rawDemo === "devnet") return "solana_devnet";
  return "local_sandbox";
}

/**
 * Anchor coordinator: QVAC sandbox subjects follow {@link resolveEffectiveQvacAnchorMode} so the
 * default QVAC demo never depends on public devnet RPC. Other subjects still honor `ANCHOR_MODE`.
 */
export function resolveCoordinatorEffectiveAnchorMode(
  subject: { externalKey: string | null; id: string; environmentId: string },
  env: NodeJS.ProcessEnv = process.env,
  hints?: QvacSandboxSubjectHints,
): EffectiveQvacAnchorMode {
  if (isQvacSandboxSubject(subject.externalKey, subject.id, subject.environmentId, hints)) {
    return resolveEffectiveQvacAnchorMode(env);
  }
  if (resolveAnchorMode(env) === "solana-devnet") return "solana_devnet";
  return "local_sandbox";
}

/** Default `local`: UI / session labeling when `APROOF_QVAC_DEMO_MODE` is unset. */
export function resolveQvacDemoMode(env: NodeJS.ProcessEnv = process.env): QvacDemoMode {
  const r = env.APROOF_QVAC_DEMO_MODE?.trim().toLowerCase();
  if (r === "devnet") return "devnet";
  if (r === "sandbox") return "sandbox";
  return "local";
}

/** `local` + `sandbox` demo labels both use the fast non-blocking coordinator budget on POST /events. */
export function qvacDemoUsesShortLocalAnchorBudget(env: NodeJS.ProcessEnv = process.env): boolean {
  const m = resolveQvacDemoMode(env);
  return m === "local" || m === "sandbox";
}

/** When true, the QVAC *integration* expects real Solana devnet anchoring (demo flag devnet). */
export function useRealSolanaDevnetForAnchoring(env: NodeJS.ProcessEnv = process.env): boolean {
  return resolveEffectiveQvacAnchorMode(env) === "solana_devnet";
}

export const QVAC_LOCAL_DEMO_ANCHOR_USER_LOG =
  "Default QVAC demo uses local_sandbox (solana-sandbox route) unless APROOF_QVAC_DEMO_MODE=devnet. " +
  "Non-QVAC subjects may still use ANCHOR_MODE=solana-devnet for real chain writes.";
