import type { QvacIntegrationStatusPayload } from "../hooks/useQvacIntegrationStatus";

/**
 * When true, anchor presentation follows local sandbox (no devnet explorer / tx rows).
 * Uses `effective_qvac_anchor_mode` from `GET /qvac/status` when present; otherwise legacy heuristic.
 */
export function qvacUiForceLocalSandboxPresentation(
  data: QvacIntegrationStatusPayload | undefined,
  isLoading: boolean,
): boolean {
  if (isLoading) return true;
  const eff = data?.effective_qvac_anchor_mode;
  if (eff === "solana_devnet") return false;
  if (eff === "local_sandbox") return true;
  return (
    data?.demo_mode === "local" ||
    data?.demo_mode === "sandbox" ||
    data?.anchor_display === "local_sandbox"
  );
}
