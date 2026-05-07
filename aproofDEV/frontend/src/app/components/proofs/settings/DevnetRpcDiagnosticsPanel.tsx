import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../ui/button";
import { useQvacAnchorDiagnostics } from "../../../../hooks/useQvacAnchorDiagnostics";
import { LoadingState } from "../../ui/loading-state";

function diagScalar(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "true" : "false";
  return String(v);
}

/** Compact Solana devnet RPC diagnostics (GET /qvac/anchor/diagnostics). */
export function DevnetRpcDiagnosticsPanel() {
  const q = useQvacAnchorDiagnostics();

  if (q.isLoading) {
    return <LoadingState message="Loading anchor / RPC diagnostics…" />;
  }
  if (q.error) {
    return (
      <p className="text-sm text-destructive border border-destructive/30 rounded-lg p-3">
        {(q.error as Error).message}
      </p>
    );
  }
  const d = q.data;
  if (!d) return null;

  const rows: [string, string][] = [
    ["SOLANA_RPC_PROVIDER (detected)", d.rpc_provider ?? "—"],
    ["RPC_PROVIDER_ID", d.rpc_provider_id ?? "—"],
    ["effective_qvac_anchor_mode", d.effective_qvac_anchor_mode],
    ["RPC_URL_SET", diagScalar(d.rpc_url_set)],
    ["RPC_REACHABLE", diagScalar(d.rpc_reachable)],
    ["LATEST_BLOCKHASH_OK", diagScalar(d.latest_blockhash_ok)],
    ["RPC_RATE_LIMIT_STATUS", d.RPC_RATE_LIMIT_STATUS],
    ["rate_limit_detected", diagScalar(d.rate_limit_detected)],
    ["ready_for_devnet_anchor", diagScalar(d.ready_for_devnet_anchor)],
    ["failed_step", d.failed_step ?? "—"],
    ["wallet_public_key", d.wallet_public_key ?? "—"],
    ["wallet_balance (lamports)", d.wallet_balance != null ? String(d.wallet_balance) : "—"],
    ["tx_send_capable", diagScalar(d.tx_send_capable)],
    ["confirmation_capable", diagScalar(d.confirmation_capable)],
    ["readiness_cached", diagScalar(d.readiness_cached)],
    ["cached_readiness_age_ms", String(d.cached_readiness_age_ms)],
    ["last_rpc_error", d.last_rpc_error ?? "—"],
  ];

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Devnet RPC diagnostics</h3>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 gap-1"
          onClick={() =>
            void navigator.clipboard.writeText(JSON.stringify(d, null, 2)).then(() => toast.message("Copied JSON"))
          }
        >
          <Copy className="w-3.5 h-3.5" />
          Copy JSON
        </Button>
      </div>
      <p className="text-xs text-muted-foreground leading-relaxed">
        Live snapshot from the API process environment. Use a dedicated <code className="text-[11px]">SOLANA_RPC_URL</code>{" "}
        (Helius, QuickNode, Alchemy, Chainstack, Triton, …) for reliable devnet anchoring.
      </p>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="min-w-0 flex flex-col gap-0.5 border-b border-border/60 pb-2 sm:border-0 sm:pb-0">
            <dt className="font-mono text-muted-foreground break-all">{k}</dt>
            <dd className="font-mono text-foreground/90 break-all whitespace-pre-wrap">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
