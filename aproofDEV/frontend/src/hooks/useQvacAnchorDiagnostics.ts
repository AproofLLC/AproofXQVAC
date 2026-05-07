import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../api/client";

export type QvacAnchorDiagnostics = {
  ok?: boolean;
  effective_qvac_anchor_mode: string;
  rpc_provider: string | null;
  rpc_provider_id: string | null;
  rpc_url_set: boolean;
  rpc_reachable: boolean | null;
  latest_blockhash_ok: boolean | null;
  wallet_public_key: string | null;
  wallet_balance: number | null;
  tx_send_capable: boolean | null;
  confirmation_capable: boolean | null;
  last_rpc_error: string | null;
  rate_limit_detected: boolean;
  RPC_RATE_LIMIT_STATUS: "healthy" | "degraded" | "rate_limited";
  readiness_cached: boolean;
  cached_readiness_age_ms: number;
  ready_for_devnet_anchor: boolean;
  failed_step: string | null;
  lines: string[];
};

export function useQvacAnchorDiagnostics(enabled = true) {
  return useQuery({
    queryKey: ["qvac-anchor-diagnostics"],
    queryFn: () => apiFetch<QvacAnchorDiagnostics>("/qvac/anchor/diagnostics"),
    staleTime: 10_000,
    enabled,
  });
}
