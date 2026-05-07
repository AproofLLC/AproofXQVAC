import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../api/client";

export type QvacIntegrationStatusPayload = {
  installed?: boolean;
  provider?: string;
  mode?: string;
  demo_mode?: string;
  anchor_mode_env?: string;
  /** Backend single source of truth — `local_sandbox` vs `solana_devnet`. */
  effective_qvac_anchor_mode?: string;
  anchor_display?: string;
  qvac_anchor_network?: string;
  qvac_anchor_ui_mode?: string;
  capabilities?: string[];
  sandbox_subject_id?: string;
};

export function useQvacIntegrationStatus() {
  return useQuery({
    queryKey: ["qvac-integration-status"],
    queryFn: () => apiFetch<QvacIntegrationStatusPayload>("/qvac/status"),
    staleTime: 300_000,
  });
}
