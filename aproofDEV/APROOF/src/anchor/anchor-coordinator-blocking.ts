import { useRealSolanaDevnetForAnchoring } from "../qvac/qvac-demo-mode-env.js";

/**
 * Sandbox scenario ingests (`processEvent` → coordinator) default to **non-blocking** for `local_sandbox`
 * so mock QVAC stays responsive. When the process is configured for **real Solana devnet** anchoring, default
 * is **blocking** so the response includes persisted anchor metadata (unless
 * `APROOF_ANCHOR_BLOCKING=false`).
 */
export function shouldAwaitSandboxIngestAnchorCoordinator(env: NodeJS.ProcessEnv = process.env): boolean {
  const v = env.APROOF_ANCHOR_BLOCKING?.trim().toLowerCase();
  if (v === "true" || v === "1") return true;
  if (v === "false" || v === "0") return false;
  if (useRealSolanaDevnetForAnchoring(env)) return true;
  return false;
}

/**
 * Public `POST /events` awaits the coordinator by default for non-demo installs and whenever
 * {@link useRealSolanaDevnetForAnchoring} is true so chain-backed proofs are anchored before the
 * response body is built. `local` / `sandbox` demo labels (mock coordinator) stay non-blocking unless
 * `APROOF_ANCHOR_BLOCKING=true`.
 */
export function shouldAwaitPostEventsAnchorCoordinator(env: NodeJS.ProcessEnv = process.env): boolean {
  const v = env.APROOF_ANCHOR_BLOCKING?.trim().toLowerCase();
  if (v === "true" || v === "1") return true;
  if (v === "false" || v === "0") return false;
  if (useRealSolanaDevnetForAnchoring(env)) return true;
  const raw = env.APROOF_QVAC_DEMO_MODE?.trim().toLowerCase();
  if (raw === "local" || raw === "sandbox") return false;
  return true;
}
