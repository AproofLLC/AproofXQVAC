import { asc, eq, inArray } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { anchorBatchItems, anchorBatches, proofUnits } from "../db/schema/index.js";
import { parseAnchorFailureFromPersistence } from "../anchor/anchor-failure-format.js";
import { displayMessageForAnchorFailureStep } from "../anchor/solana-rpc-errors.js";
import { SOLANA_SANDBOX_ROUTE } from "../anchor/sandbox-anchor-constants.js";
import { buildSolanaSandboxAttestationForBatch } from "../anchor/solana-simulated-attestation.js";
import type { AnchorStatus, ProductProof } from "../product/product-proof.js";

/**
 * Binds the in-memory `product_proof` to persisted anchor rows so POST/GET reflect the data plane
 * the proof engine and sandbox coordinator actually wrote.
 */
export async function applyPersistedAnchorToProductProof(
  db: Db,
  eventId: string,
  productProof: ProductProof,
): Promise<void> {
  const units = await db
    .select({
      proofId: proofUnits.proofId,
      anchorState: proofUnits.anchorState,
      anchorBatchId: proofUnits.anchorBatchId,
    })
    .from(proofUnits)
    .where(eq(proofUnits.eventId, eventId));

  if (units.length === 0) return;

  /** Batch linked to the primary proof row (same id as `product_proof.proof_id` / verification lookup). */
  const primaryBatchId =
    units.find((u) => u.proofId === productProof.proof_id)?.anchorBatchId ?? null;

  const batchIds = [
    ...new Set(units.map((u) => u.anchorBatchId).filter((x): x is string => x !== null)),
  ];

  const batchSelect = {
    id: anchorBatches.id,
    chainName: anchorBatches.chainName,
    chainFamily: anchorBatches.chainFamily,
    cluster: anchorBatches.cluster,
    batchHash: anchorBatches.batchHash,
    anchorPayload: anchorBatches.anchorPayload,
    txRef: anchorBatches.txRef,
    txSignature: anchorBatches.txSignature,
    explorerUrl: anchorBatches.explorerUrl,
    walletPublicKey: anchorBatches.walletPublicKey,
    confirmationStatus: anchorBatches.confirmationStatus,
    errorMessage: anchorBatches.errorMessage,
    onChainSlot: anchorBatches.onChainSlot,
    rpcFailureStep: anchorBatches.rpcFailureStep,
    rootHash: anchorBatches.rootHash,
    proofCount: anchorBatches.proofCount,
    anchorMode: anchorBatches.anchorMode,
    createdAt: anchorBatches.createdAt,
    anchoredAt: anchorBatches.anchoredAt,
    simulatedSignature: anchorBatches.simulatedSignature,
    simulatedSlot: anchorBatches.simulatedSlot,
    simulatedCommitment: anchorBatches.simulatedCommitment,
    externalAttested: anchorBatches.externalAttested,
    status: anchorBatches.status,
  } as const;

  let latestMeta: {
    id: string;
    chainName: string;
    chainFamily: string;
    cluster: string;
    batchHash: string;
    anchorPayload: string | null;
    txRef: string | null;
    txSignature: string | null;
    explorerUrl: string | null;
    walletPublicKey: string | null;
    confirmationStatus: string | null;
    errorMessage: string | null;
    onChainSlot: string | null;
    rpcFailureStep: string | null;
    rootHash: string;
    proofCount: number;
    anchorMode: string;
    createdAt: Date;
    anchoredAt: Date | null;
    simulatedSignature: string | null;
    simulatedSlot: string | null;
    simulatedCommitment: string;
    externalAttested: boolean;
    status: string;
  } | null = null;

  if (batchIds.length) {
    const batchRows = await db.select(batchSelect).from(anchorBatches).where(inArray(anchorBatches.id, batchIds));

    type BatchRow = (typeof batchRows)[number];
    let row: BatchRow | undefined;

    const primaryRow =
      primaryBatchId !== null ? batchRows.find((b) => b.id === primaryBatchId) : undefined;
    const sandboxConfirmedRows = batchRows.filter(
      (b) => b.chainName === SOLANA_SANDBOX_ROUTE && b.status === "confirmed",
    );
    const staleFailedDevnetPrimary =
      primaryRow?.chainName === "solana-devnet" &&
      primaryRow?.status === "failed" &&
      sandboxConfirmedRows.length > 0;

    if (primaryRow && !staleFailedDevnetPrimary) {
      row = primaryRow;
    } else {
      const ranked = [...batchRows].sort((a, b) => {
        const aSb = a.chainName === SOLANA_SANDBOX_ROUTE ? 1 : 0;
        const bSb = b.chainName === SOLANA_SANDBOX_ROUTE ? 1 : 0;
        if (aSb !== bSb) return bSb - aSb;
        const rankStatus = (s: string) =>
          s === "confirmed" ? 4 : s === "submitted" ? 3 : s === "failed" ? 0 : 2;
        const rs = rankStatus(a.status) - rankStatus(b.status);
        if (rs !== 0) return -rs;
        const aDevFail = a.chainName === "solana-devnet" && a.status === "failed" ? 1 : 0;
        const bDevFail = b.chainName === "solana-devnet" && b.status === "failed" ? 1 : 0;
        if (aDevFail !== bDevFail) return aDevFail - bDevFail;
        if (b.proofCount !== a.proofCount) return b.proofCount - a.proofCount;
        if (a.id === primaryBatchId) return -1;
        if (b.id === primaryBatchId) return 1;
        return b.createdAt.getTime() - a.createdAt.getTime();
      });
      row = ranked[0];
    }

    if (row) {
      latestMeta = {
        id: row.id,
        chainName: row.chainName,
        chainFamily: row.chainFamily,
        cluster: row.cluster,
        batchHash: row.batchHash,
        anchorPayload: row.anchorPayload,
        txRef: row.txRef,
        txSignature: row.txSignature,
        explorerUrl: row.explorerUrl,
        walletPublicKey: row.walletPublicKey,
        confirmationStatus: row.confirmationStatus,
        errorMessage: row.errorMessage,
        onChainSlot: row.onChainSlot,
        rpcFailureStep: row.rpcFailureStep,
        rootHash: row.rootHash,
        proofCount: row.proofCount,
        anchorMode: row.anchorMode,
        createdAt: row.createdAt,
        anchoredAt: row.anchoredAt,
        simulatedSignature: row.simulatedSignature,
        simulatedSlot: row.simulatedSlot,
        simulatedCommitment: row.simulatedCommitment,
        externalAttested: row.externalAttested,
        status: row.status,
      };
    }
  }

  const anyFailedRaw = units.some((u) => u.anchorState === "failed");
  const anySubmittedAwaitingConfirm = units.some((u) => u.anchorState === "submitted");
  const allConfirmed = units.every((u) => u.anchorState === "confirmed");
  const anyBatched = units.some(
    (u) => (u.anchorState === "submitted" || (u.anchorState === "pending" && u.anchorBatchId !== null)),
  );
  const anyInBatch = units.some((u) => u.anchorBatchId !== null);

  const sandboxBatchWin =
    latestMeta &&
    latestMeta.chainName === SOLANA_SANDBOX_ROUTE &&
    latestMeta.status === "confirmed" &&
    units.length > 0 &&
    units.every((u) => u.anchorBatchId === latestMeta.id && u.anchorState === "confirmed");

  let anchorStatus: AnchorStatus;
  if (sandboxBatchWin) {
    anchorStatus = "anchored";
  } else if (anyFailedRaw) {
    anchorStatus = "anchor_failed";
  } else if (anySubmittedAwaitingConfirm && anyInBatch) {
    anchorStatus = "confirmation_pending";
  } else if (allConfirmed && anyInBatch) {
    anchorStatus = "anchored";
  } else if (anyBatched) {
    anchorStatus = "batched";
  } else {
    anchorStatus = "pending";
  }

  const firstBatch = units.find((u) => u.anchorBatchId !== null);

  productProof.anchor_status = anchorStatus;
  productProof.anchor_batch_id = latestMeta?.id ?? firstBatch?.anchorBatchId ?? null;
  const anchorMode = latestMeta?.anchorMode ?? "mock";
  const isSolanaDevnetRoute =
    anchorMode === "solana-devnet" || latestMeta?.chainName === "solana-devnet";
  const isSolanaSandboxRoute = latestMeta?.chainName === SOLANA_SANDBOX_ROUTE;
  const realSolanaDevnetAttestation =
    isSolanaDevnetRoute && Boolean(latestMeta?.txSignature?.trim());
  productProof.anchor_chain = realSolanaDevnetAttestation
    ? "solana-devnet"
    : isSolanaDevnetRoute
      ? "solana-devnet"
      : isSolanaSandboxRoute
        ? SOLANA_SANDBOX_ROUTE
        : anchorMode === "sandbox"
          ? "sandbox"
          : anchorMode === "disabled"
            ? "mock"
            : anchorMode === "mock"
              ? "mock"
              : "sandbox";
  productProof.anchor_mode = anchorMode;
  productProof.anchor_tx_hash = latestMeta?.txSignature ?? latestMeta?.txRef ?? null;
  productProof.anchor_timestamp = latestMeta?.anchoredAt
    ? latestMeta.anchoredAt.toISOString()
    : (latestMeta?.createdAt.toISOString() ?? null);
  productProof.anchor_payload = latestMeta?.anchorPayload ?? null;
  productProof.anchor_explorer_url = latestMeta?.explorerUrl ?? null;
  productProof.anchor_wallet_public_key = latestMeta?.walletPublicKey ?? null;
  productProof.anchor_confirmation_status = latestMeta?.confirmationStatus ?? null;
  const rawErr = latestMeta?.errorMessage ?? null;
  const stepFromCol = latestMeta?.rpcFailureStep?.trim() || null;
  const parsed = parseAnchorFailureFromPersistence(rawErr);
  const resolvedStep = stepFromCol ?? parsed.step;
  const pretty = displayMessageForAnchorFailureStep(resolvedStep);
  productProof.anchor_failure_step = anchorStatus === "anchor_failed" ? resolvedStep : null;
  productProof.anchor_error_message =
    anchorStatus === "anchor_failed" ? (pretty ?? (parsed.message || rawErr)) : null;
  productProof.anchor_on_chain_slot = latestMeta?.onChainSlot?.trim() || null;
  productProof.anchor_root_hash = latestMeta?.rootHash ?? null;

  if (latestMeta?.chainName === SOLANA_SANDBOX_ROUTE && latestMeta.status === "confirmed") {
    productProof.anchor_mode = "sandbox";
    productProof.anchor_chain = SOLANA_SANDBOX_ROUTE;
    productProof.anchor_tx_hash = null;
    productProof.anchor_explorer_url = null;
    productProof.anchor_wallet_public_key = null;
    productProof.anchor_failure_step = null;
    productProof.anchor_error_message = null;
  }

  if (latestMeta?.id) {
    const itemRows = await db
      .select({ proofId: anchorBatchItems.proofId })
      .from(anchorBatchItems)
      .where(eq(anchorBatchItems.batchId, latestMeta.id))
      .orderBy(asc(anchorBatchItems.ordinal));
    productProof.anchor_proof_ids = itemRows.map((r) => r.proofId);
    productProof.anchor_proof_count =
      itemRows.length > 0 ? itemRows.length : latestMeta.proofCount ?? null;
  } else {
    productProof.anchor_proof_count = latestMeta?.proofCount ?? null;
    productProof.anchor_proof_ids = [...new Set(units.map((u) => u.proofId))];
  }
  if (latestMeta) {
    productProof.solana_sandbox = buildSolanaSandboxAttestationForBatch(latestMeta);
  } else {
    productProof.solana_sandbox = null;
  }
}
