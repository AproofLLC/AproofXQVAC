import type { ProductProof } from "../../../api/types";
import { normalizeAnchorMetadataFromApi, shortHash } from "../../../api/anchor-metadata";
import { ANCHOR_DEVNET_FAILURE_EXPLAINER } from "../../../constants/anchor-user-messages";
import { useQvacIntegrationStatus } from "../../../hooks/useQvacIntegrationStatus";
import { qvacUiForceLocalSandboxPresentation } from "../../../util/qvac-anchor-ui";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { TruthRow, TruthSection, truthJson, truthScalar } from "./truth-display";
import { Copy } from "lucide-react";
import { toast } from "sonner";

export function ProofAnchorMetadataSection({
  pp,
  anchorMetadata,
  variant = "full",
}: {
  pp: ProductProof | undefined;
  anchorMetadata: Record<string, unknown>;
  /** `inline`: omit long copy — used under Traceability version rows (same payload as Proofs tab). */
  variant?: "full" | "inline";
}) {
  const qvacQ = useQvacIntegrationStatus();
  const forceLocalSandbox = qvacUiForceLocalSandboxPresentation(qvacQ.data, qvacQ.isLoading);
  const lifecycle =
    typeof anchorMetadata.anchor_state === "string" ? anchorMetadata.anchor_state : null;
  const ssFromMeta = anchorMetadata.solana_sandbox;
  const ss =
    pp?.solana_sandbox ??
    (ssFromMeta && typeof ssFromMeta === "object" && ssFromMeta !== null
      ? (ssFromMeta as ProductProof["solana_sandbox"])
      : undefined);
  const canonical = anchorMetadata as Record<string, unknown>;
  const meta = normalizeAnchorMetadataFromApi(
    {
      ...canonical,
      anchor_chain: pp?.anchor_chain,
      anchor_tx_hash: pp?.anchor_tx_hash,
      anchor_timestamp: pp?.anchor_timestamp,
      anchor_batch_id: pp?.anchor_batch_id,
      anchor_root_hash: pp?.anchor_root_hash,
      proof_count: pp?.anchor_proof_count,
      anchor_proof_count: pp?.anchor_proof_count,
      proof_ids: pp?.anchor_proof_ids,
      anchor_proof_ids: pp?.anchor_proof_ids,
      explorer_url: pp?.anchor_explorer_url,
      wallet_public_key: pp?.anchor_wallet_public_key,
      confirmation_status: pp?.anchor_confirmation_status,
      error_message: pp?.anchor_error_message,
      anchor_status: pp?.anchor_status,
      anchor_mode: pp?.anchor_mode ?? (canonical.anchor_mode as string | undefined),
    },
    { forceLocalSandbox },
  );
  const isRealDevnetTx = !forceLocalSandbox && meta.anchor_mode === "solana-devnet" && Boolean(meta.tx_signature);
  const isConfirmationPending =
    pp?.anchor_status === "confirmation_pending" || meta.status === "confirmation_pending";
  const anchorChainHeading = (() => {
    if (forceLocalSandbox) {
      const failed =
        meta.status === "failed" || pp?.anchor_status === "anchor_failed" || Boolean(meta.error_message?.trim?.());
      const inFlight =
        pp?.anchor_status === "anchor_pending" ||
        pp?.anchor_status === "pending" ||
        pp?.anchor_status === "batched" ||
        meta.status === "pending";
      if (failed) return "Proof → Batch Root → Local Sandbox Attempt";
      if (inFlight && pp?.anchor_status !== "anchored") return "Proof → Batch Root → Local Sandbox Attempt";
      return "Proof → Batch Root → Local Sandbox Anchor";
    }
    const devnet = meta.anchor_mode === "solana-devnet";
    const failed =
      meta.status === "failed" || pp?.anchor_status === "anchor_failed" || Boolean(meta.error_message?.trim?.());
    const noTx = !meta.tx_signature?.trim();
    if (devnet && isConfirmationPending && meta.tx_signature) return "Proof → Batch Root → Solana Devnet Tx (confirming)";
    if (devnet && failed) return "Proof → Batch Root → Solana Devnet Attempt";
    if (devnet && noTx) return "Proof → Batch Root → Solana Devnet Attempt";
    if (devnet && meta.tx_signature) return "Proof → Batch Root → Solana Devnet Tx";
    return "Proof → Batch Root → Anchor";
  })();
  const badgeLabel = forceLocalSandbox
    ? isConfirmationPending
      ? "Sandbox anchor retrying"
      : meta.status === "failed" || pp?.anchor_status === "anchor_failed"
        ? "Sandbox anchor failed"
        : pp?.anchor_status === "anchor_pending" || meta.status === "pending"
          ? "Sandbox anchor pending"
          : "Local sandbox anchor"
    : isConfirmationPending && meta.anchor_mode === "solana-devnet"
      ? "Solana devnet — confirmation pending"
    : isRealDevnetTx && meta.status === "confirmed"
    ? "Anchored on Solana Devnet"
    : meta.status === "failed" && meta.anchor_mode === "solana-devnet"
      ? "Solana devnet anchor failed"
      : pp?.anchor_status === "anchor_pending" && meta.anchor_mode === "solana-devnet"
        ? "Solana devnet anchor pending"
      : meta.network === "sandbox" || meta.anchor_mode === "sandbox"
        ? "Sandbox anchor"
        : meta.status === "mocked" || meta.network === "mock"
          ? "Local demo anchor"
          : meta.status === "pending" || pp?.anchor_status === "anchor_pending"
            ? "Anchor pending"
            : meta.status === "failed"
              ? "Anchor failed"
              : meta.status === "disabled"
                ? "Anchor disabled"
                : "Not anchored yet";
  const anchorModeRow =
    forceLocalSandbox || meta.network === "solana-sandbox" || meta.anchor_mode === "sandbox"
      ? "sandbox"
      : isConfirmationPending && meta.anchor_mode === "solana-devnet"
        ? "Solana devnet (confirmation in progress)"
      : isRealDevnetTx && meta.status === "confirmed"
        ? "Solana devnet"
        : meta.anchor_mode === "solana-devnet"
          ? "Solana devnet (no on-chain transaction yet)"
          : meta.status === "mocked" || meta.network === "mock"
            ? "Local demo / mock"
            : meta.status === "pending" || pp?.anchor_status === "anchor_pending"
              ? "Anchor pending"
              : meta.status === "failed"
                ? "Anchor failed"
                : meta.status === "disabled"
                  ? "Anchor disabled"
                  : "Not anchored yet";
  const explorerDisplayHref =
    !forceLocalSandbox &&
    Boolean(meta.tx_signature?.trim()) &&
    (pp?.anchor_explorer_url?.trim() || meta.explorer_url?.trim() || "").length > 0
      ? pp?.anchor_explorer_url?.trim() || meta.explorer_url?.trim() || null
      : null;
  return (
    <TruthSection title={variant === "inline" ? "Anchor metadata" : "G. Anchor metadata"}>
      {!pp ? (
        <div className="text-sm text-muted-foreground">No data</div>
      ) : (
        <>
          {qvacQ.isLoading ? (
            <p className="text-xs text-muted-foreground mb-2">Anchor metadata loading…</p>
          ) : null}
          {variant === "full" ? (
            <p className="text-xs text-muted-foreground mb-2">
              Displays canonical Solana anchor fields from backend responses only.{" "}
              <span className="text-muted-foreground/90">
                <strong className="text-foreground/85 font-medium">anchor_batch_id</strong> is the database id for the
                anchor batch tied to this proof&apos;s primary unit;{" "}
                <strong className="text-foreground/85 font-medium">root_hash</strong> and{" "}
                <strong className="text-foreground/85 font-medium">solana_sandbox.batch_hash</strong> are cryptographic
                digests for that batch—not a second batch id.
              </span>
            </p>
          ) : (
            <p className="text-[10px] text-muted-foreground mb-2">
              Loaded from <span className="font-mono">GET /proofs/:id</span> — same envelope as the Proofs tab for this
              <span className="font-mono"> proof_id</span>.
            </p>
          )}
          {meta.status === "failed" && meta.anchor_mode === "solana-devnet" && !forceLocalSandbox ? (
            <p className="text-xs text-amber-900 dark:text-amber-100/90 bg-amber-500/15 border border-amber-500/35 rounded-md px-2 py-2 mb-2 leading-relaxed">
              {meta.error_message?.trim() || ANCHOR_DEVNET_FAILURE_EXPLAINER}
            </p>
          ) : null}
          {forceLocalSandbox && meta.status === "failed" ? (
            <p className="text-xs text-amber-900 dark:text-amber-100/90 bg-amber-500/15 border border-amber-500/35 rounded-md px-2 py-2 mb-2 leading-relaxed">
              Sandbox anchor failed
            </p>
          ) : null}
          {isConfirmationPending && meta.anchor_mode === "solana-devnet" ? (
            <p className="text-xs text-muted-foreground border border-border/80 rounded-md px-2 py-2 mb-2 leading-relaxed">
              Transaction was submitted to Solana devnet; final confirmation is still resolving. Use the explorer link
              below to verify on-chain status.
            </p>
          ) : null}
          {pp?.anchor_status === "anchor_pending" &&
          meta.anchor_mode === "solana-devnet" &&
          meta.status !== "failed" ? (
            <p className="text-xs text-muted-foreground border border-border/80 rounded-md px-2 py-2 mb-2 leading-relaxed">
              Solana devnet anchor is still running in the background. This view will update when anchoring finishes or
              fails.
            </p>
          ) : null}
          {forceLocalSandbox && pp?.anchor_status === "anchor_pending" && meta.status !== "failed" ? (
            <p className="text-xs text-muted-foreground border border-border/80 rounded-md px-2 py-2 mb-2 leading-relaxed">
              Sandbox anchor is still running in the background. This view will update when anchoring finishes or fails.
            </p>
          ) : null}
          {lifecycle ? (
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs text-muted-foreground">Lifecycle</span>
              <Badge variant="outline" className="text-[10px] font-normal">
                {lifecycle}
              </Badge>
            </div>
          ) : null}
          <div className="mb-2">
            <Badge variant={isRealDevnetTx && meta.status === "confirmed" ? "default" : "secondary"}>
              {badgeLabel}
            </Badge>
          </div>
          <div className="text-xs text-muted-foreground mb-2">{anchorChainHeading}</div>
          <TruthRow label="anchor_status" value={truthScalar(pp.anchor_status)} />
          <TruthRow label="anchor_failure_step" value={truthScalar(pp.anchor_failure_step ?? null)} />
          <TruthRow label="anchor_on_chain_slot" value={truthScalar(pp.anchor_on_chain_slot ?? null)} />
          <TruthRow label="Anchor mode" value={truthScalar(anchorModeRow)} />
          <TruthRow label="status" value={truthScalar(meta.status)} />
          <TruthRow
            label="network"
            value={truthScalar(
              forceLocalSandbox ? "sandbox" : meta.network ?? (meta.anchor_mode === "solana-devnet" ? "solana-devnet" : "Not anchored yet"),
            )}
          />
          <TruthRow label="root_hash" value={truthScalar(meta.root_hash ?? "Not anchored yet")} />
          <TruthRow label="proof_count" value={truthScalar(meta.proof_count)} />
          <TruthRow
            label="tx_signature"
            value={truthScalar(
              forceLocalSandbox
                ? "No Solana transaction"
                : meta.tx_signature?.trim()
                  ? shortHash(meta.tx_signature)
                  : "No Solana transaction",
            )}
          />
          {!forceLocalSandbox && meta.tx_signature?.trim() ? (
            <div className="flex justify-end -mt-1 mb-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs gap-1"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(meta.tx_signature ?? "")
                    .then(() => toast.message("Copied signature"))
                }
              >
                <Copy className="w-3 h-3" />
                Copy full signature
              </Button>
            </div>
          ) : null}
          {!forceLocalSandbox ? (
            <>
              <TruthRow
                label="wallet_public_key"
                value={truthScalar(
                  isRealDevnetTx && meta.wallet_public_key
                    ? shortHash(meta.wallet_public_key)
                    : meta.anchor_mode === "solana-devnet"
                      ? "No on-chain transaction yet"
                      : "Not anchored yet",
                )}
              />
              <TruthRow
                label="confirmation_status"
                value={truthScalar(
                  isRealDevnetTx
                    ? (meta.confirmation_status ?? "Not anchored yet")
                    : meta.anchor_mode === "solana-devnet"
                      ? "No on-chain transaction yet"
                      : meta.confirmation_status ?? "Not anchored yet",
                )}
              />
            </>
          ) : null}
          <TruthRow label="anchored_at" value={truthScalar(meta.anchored_at)} />
          {!forceLocalSandbox ? (
            <TruthRow
              label="error_message"
              value={
                meta.error_message?.includes("RPC rate limited / 429")
                  ? truthScalar("RPC rate limited / 429")
                  : truthScalar(meta.error_message ? meta.error_message : null)
              }
            />
          ) : pp.anchor_status !== "anchored" ? (
            <TruthRow
              label="error_message"
              value={truthScalar(
                meta.error_message?.trim()
                  ? /rpc|rate|429|devnet|solana\s+cluster/i.test(meta.error_message)
                    ? "Sandbox anchor failed"
                    : meta.error_message
                  : null,
              )}
            />
          ) : null}
          <TruthRow
            label="explorer_url"
            value={
              forceLocalSandbox
                ? truthScalar("No Solana transaction")
                : explorerDisplayHref ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <a className="underline" href={explorerDisplayHref} target="_blank" rel="noreferrer">
                      View on Solana Explorer →
                    </a>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs gap-1 shrink-0"
                      onClick={() =>
                        void navigator.clipboard.writeText(explorerDisplayHref).then(() => toast.message("Copied URL"))
                      }
                    >
                      <Copy className="w-3 h-3" />
                      Copy
                    </Button>
                  </span>
                ) : meta.anchor_mode === "solana-devnet" ? (
                  truthScalar("Awaiting on-chain transaction")
                ) : (
                  truthScalar("—")
                )
            }
          />
          <TruthRow label="anchor_batch_id" value={truthScalar(pp.anchor_batch_id ?? meta.batch_id)} />
          {meta.proof_ids.length > 0 ? (
            <div className="pt-2">
              <div className="text-xs text-muted-foreground">proof_ids</div>
              <pre className="p-2 rounded bg-muted/30 text-[11px] whitespace-pre-wrap break-words max-w-full">
                {truthJson(meta.proof_ids)}
              </pre>
            </div>
          ) : null}
          <TruthRow label="anchor_payload" value={truthScalar(anchorMetadata.anchor_payload ?? pp.anchor_payload)} />
          {ss ? (
            <>
              <TruthRow label="solana_sandbox.batch_hash" value={truthScalar(ss.batch_hash)} />
              <TruthRow
                label={forceLocalSandbox ? "Local sandbox simulated signature" : "solana_sandbox.simulated_signature"}
                value={truthScalar(ss.simulated_signature)}
              />
              <TruthRow label="solana_sandbox.simulated_slot" value={truthScalar(ss.simulated_slot)} />
              <TruthRow label="solana_sandbox.simulated_commitment" value={truthScalar(ss.simulated_commitment)} />
              <TruthRow label="solana_sandbox.external_attested" value={truthScalar(String(ss.external_attested))} />
            </>
          ) : meta.anchor_mode === "solana-devnet" && isRealDevnetTx ? (
            <TruthRow
              label="solana_sandbox"
              value="— Not applicable on Devnet (real transaction — use explorer_url / tx_signature above). This block only appears for the solana-sandbox route; it is not a second anchor."
            />
          ) : (
            <TruthRow label="solana_sandbox" value="— (not linked / not on solana-sandbox batch yet)" />
          )}
          <TruthRow label="proof_digest" value={truthScalar(pp.proof_digest)} />
        </>
      )}
    </TruthSection>
  );
}
