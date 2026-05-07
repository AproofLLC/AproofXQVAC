/**
 * Sandbox scenario ingests (`processEvent` → coordinator) default to **non-blocking** so QVAC UI stays responsive.
 * Set `APROOF_ANCHOR_BLOCKING=true` to await coordinator (e.g. integration tests).
 */
export function shouldAwaitSandboxIngestAnchorCoordinator(env: NodeJS.ProcessEnv = process.env): boolean {
  const v = env.APROOF_ANCHOR_BLOCKING?.trim().toLowerCase();
  if (v === "true" || v === "1") return true;
  if (v === "false" || v === "0") return false;
  return false;
}

/**
 * Public `POST /events` awaits the coordinator by default for non-demo installs.
 * When `APROOF_QVAC_DEMO_MODE` is `local` or `devnet`, default is non-blocking so QVAC UI stays responsive.
 */
export function shouldAwaitPostEventsAnchorCoordinator(env: NodeJS.ProcessEnv = process.env): boolean {
  const v = env.APROOF_ANCHOR_BLOCKING?.trim().toLowerCase();
  if (v === "true" || v === "1") return true;
  if (v === "false" || v === "0") return false;
  const raw = env.APROOF_QVAC_DEMO_MODE?.trim().toLowerCase();
  if (raw === "local" || raw === "devnet") return false;
  return true;
}
