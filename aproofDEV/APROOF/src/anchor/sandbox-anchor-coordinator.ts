import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { anchorBatchItems, anchorBatches, baselines, environments, proofUnits, subjects } from "../db/schema/index.js";
import { PIPELINE_PROOF_ANGLE_ORDER } from "../pipeline/active-angles.js";
import { mvpAnchorBatchHashes, proofDigest } from "../protocol/anchor-batch-hash.js";
import {
  formatSandboxAnchorPayload,
  SANDBOX_ANCHOR_BATCH_MAX_UNITS,
  SOLANA_CHAIN_FAMILY,
  SOLANA_SANDBOX_CLUSTER,
  SOLANA_SANDBOX_ROUTE,
} from "./sandbox-anchor-constants.js";
import {
  resolveAnchorMode,
  resolveSolanaDevnetConfig,
  SolanaAnchorConfirmationPendingError,
  SolanaAnchorRpcError,
  submitSolanaDevnetMemo,
} from "./solana-devnet-anchor.js";
import {
  SIMULATED_COMMITMENT_SANDBOX_FINALIZED,
  simulatedSignatureFromBatchHash,
  simulatedSlotFromBatchHash,
} from "./solana-simulated-attestation.js";
import { resolveCoordinatorEffectiveAnchorMode, resolveEffectiveQvacAnchorMode } from "../qvac/qvac-demo-mode-env.js";
import { isQvacSandboxSubject, QVAC_SANDBOX_BASELINE_ID, type QvacSandboxSubjectHints } from "../qvac/qvac-sandbox-constants.js";
const ANCHOR_DEBUG = process.env.APROOF_ANCHOR_DEBUG === "1";

const DEVNET_SIM_COMMITMENT_PLACEHOLDER = "not_applicable" as const;

/**
 * Forms batches from pending proof units using the canonical per-unit proof digest, persists
 * `anchor_batches` + `anchor_batch_items`, and advances unit `anchor_state` to `confirmed` or `failed`.
 *
 * Effective mode (`resolveCoordinatorEffectiveAnchorMode`) selects local sandbox vs real devnet.
 * In `solana_devnet` effective mode, failures never downgrade to simulated Solana success.
 */
export async function runSandboxAnchorCoordinatorForSubject(
  db: Db,
  params: { subjectId: string; organizationId: string; environmentId: string },
): Promise<{ batchesCreated: number }> {
  const [sub] = await db
    .select({
      id: subjects.id,
      externalKey: subjects.externalKey,
      environmentMode: environments.mode,
      environmentName: environments.name,
    })
    .from(subjects)
    .innerJoin(environments, eq(subjects.environmentId, environments.id))
    .where(
      and(
        eq(subjects.id, params.subjectId),
        eq(subjects.organizationId, params.organizationId),
        eq(subjects.environmentId, params.environmentId),
      ),
    )
    .limit(1);
  if (!sub) return { batchesCreated: 0 };

  const baselineRows = await db
    .select({ definition: baselines.definition })
    .from(baselines)
    .where(eq(baselines.subjectId, sub.id));

  let qvacHints: QvacSandboxSubjectHints = {
    environmentMode: sub.environmentMode,
    environmentName: sub.environmentName,
    qvacHardwiredBaseline: false,
    baselineId: null,
    modelRuntime: null,
  };
  for (const row of baselineRows) {
    const serialized = JSON.stringify(row.definition);
    if (serialized.includes(QVAC_SANDBOX_BASELINE_ID)) {
      qvacHints = {
        ...qvacHints,
        qvacHardwiredBaseline: true,
        baselineId: QVAC_SANDBOX_BASELINE_ID,
        modelRuntime: "qvac",
      };
      break;
    }
  }

  const coordinatorEffective = resolveCoordinatorEffectiveAnchorMode(
    {
      externalKey: sub.externalKey,
      id: sub.id,
      environmentId: params.environmentId,
    },
    process.env,
    qvacHints,
  );
  if (
    coordinatorEffective === "local_sandbox" &&
    isQvacSandboxSubject(sub.externalKey, sub.id, params.environmentId, qvacHints)
  ) {
    const stuck = await db
      .select({
        proofId: proofUnits.proofId,
        batchId: proofUnits.anchorBatchId,
      })
      .from(proofUnits)
      .innerJoin(anchorBatches, eq(proofUnits.anchorBatchId, anchorBatches.id))
      .where(
        and(
          eq(proofUnits.subjectId, params.subjectId),
          eq(proofUnits.anchorState, "failed"),
          eq(anchorBatches.chainName, "solana-devnet"),
        ),
      );
    if (stuck.length > 0) {
      const proofIds = stuck.map((s) => s.proofId);
      const batchIds = [
        ...new Set(stuck.map((s) => s.batchId).filter((x): x is string => Boolean(x))),
      ];
      await db.transaction(async (tx) => {
        await tx
          .update(proofUnits)
          .set({ anchorState: "pending", anchorBatchId: null })
          .where(inArray(proofUnits.proofId, proofIds));
        for (const bid of batchIds) {
          await tx.delete(anchorBatchItems).where(eq(anchorBatchItems.batchId, bid));
          await tx.delete(anchorBatches).where(eq(anchorBatches.id, bid));
        }
      });
    }
  }

  let batchesCreated = 0;

  while (true) {
    const pendingRows = await db
      .select({
        proofId: proofUnits.proofId,
        eventId: proofUnits.eventId,
        angle: proofUnits.angle,
        status: proofUnits.status,
        deltaCode: proofUnits.deltaCode,
        createdAt: proofUnits.createdAt,
      })
      .from(proofUnits)
      .innerJoin(subjects, eq(proofUnits.subjectId, subjects.id))
      .where(
        and(
          eq(proofUnits.subjectId, params.subjectId),
          eq(subjects.organizationId, params.organizationId),
          eq(subjects.environmentId, params.environmentId),
          eq(proofUnits.anchorState, "pending"),
          isNull(proofUnits.anchorBatchId),
        ),
      )
      .orderBy(asc(proofUnits.createdAt), asc(proofUnits.proofId));

    if (pendingRows.length === 0) break;

    const byEvent = new Map<string, typeof pendingRows>();
    for (const row of pendingRows) {
      const arr = byEvent.get(row.eventId) ?? [];
      arr.push(row);
      byEvent.set(row.eventId, arr);
    }

    let chosen: typeof pendingRows | null = null;
    let bestMinCreated = Infinity;
    for (const units of byEvent.values()) {
      if (units.length !== SANDBOX_ANCHOR_BATCH_MAX_UNITS) continue;
      const minCreated = Math.min(...units.map((u) => u.createdAt.getTime()));
      if (minCreated < bestMinCreated) {
        bestMinCreated = minCreated;
        chosen = units;
      }
    }
    if (!chosen) break;

    const angleOrder = (a: string) =>
      PIPELINE_PROOF_ANGLE_ORDER.indexOf(a as (typeof PIPELINE_PROOF_ANGLE_ORDER)[number]);
    const slice = [...chosen].sort((a, b) => angleOrder(a.angle) - angleOrder(b.angle));
    const orderedDigests = slice.map((u) =>
      proofDigest({
        proof_id: u.proofId,
        angle: u.angle,
        status: u.status,
        delta_code: u.deltaCode,
      }),
    );
    const { batchHash, rootHash } = mvpAnchorBatchHashes(orderedDigests);
    const payload = formatSandboxAnchorPayload(rootHash);
    const now = new Date();
    const resolvedMode = resolveAnchorMode();
    const proofIds = slice.map((s) => s.proofId);

    const batchId = randomUUID();
    let nextStatus: "confirmed" | "failed" | "submitted" = "confirmed";
    let txSignature: string | null = null;
    let explorerUrl: string | null = null;
    let walletPublicKey: string | null = null;
    let confirmationStatus: string | null = null;
    let anchoredAt: Date | null = null;
    let errorMessage: string | null = null;
    let onChainSlot: string | null = null;
    let rpcFailureStep: string | null = null;

    let persistAnchorMode: string;
    let chainNameForRow: string;
    let clusterForRow: string;
    let simSig: string | null;
    let simSlot: string | null;
    let simCommitment: string;

    if (coordinatorEffective === "local_sandbox") {
      persistAnchorMode = resolvedMode === "disabled" ? "disabled" : "sandbox";
      chainNameForRow = SOLANA_SANDBOX_ROUTE;
      clusterForRow = SOLANA_SANDBOX_CLUSTER;
      simSig = simulatedSignatureFromBatchHash(batchHash);
      simSlot = simulatedSlotFromBatchHash(batchHash);
      simCommitment = SIMULATED_COMMITMENT_SANDBOX_FINALIZED;

      if (resolvedMode === "mock" || resolvedMode === "sandbox") {
        confirmationStatus = "mocked";
        nextStatus = "confirmed";
      } else {
        confirmationStatus = null;
        nextStatus = "confirmed";
      }

      if (ANCHOR_DEBUG) {
        console.info(
          "[anchor] local sandbox batch",
          JSON.stringify({
            effective: coordinatorEffective,
            resolved_mode: resolvedMode,
            persist_anchor_mode: persistAnchorMode,
            root_hash: rootHash,
            proof_count: slice.length,
          }),
        );
      }
    } else {
      persistAnchorMode = "solana-devnet";
      chainNameForRow = "solana-devnet";
      clusterForRow = "devnet";
      simSig = null;
      simSlot = null;
      simCommitment = DEVNET_SIM_COMMITMENT_PLACEHOLDER;

      if (resolvedMode !== "solana-devnet") {
        nextStatus = "failed";
        errorMessage =
          "SOLANA_CONFIG_INVALID: ANCHOR_MODE must be solana-devnet when EFFECTIVE_QVAC_ANCHOR_MODE=solana_devnet. " +
          "Set APROOF_QVAC_DEMO_MODE=local to use local sandbox only, or set ANCHOR_MODE=solana-devnet.";
        confirmationStatus = null;
        if (ANCHOR_DEBUG) {
          console.warn(
            "[anchor] devnet effective mode but ANCHOR_MODE is not solana-devnet",
            JSON.stringify({ resolved_mode: resolvedMode }),
          );
        }
      } else {
        if (
          isQvacSandboxSubject(sub.externalKey, sub.id, params.environmentId, qvacHints) &&
          resolveEffectiveQvacAnchorMode(process.env) !== "solana_devnet"
        ) {
          throw new Error("QVAC sandbox mode attempted real Solana devnet transport");
        }
        try {
          const config = resolveSolanaDevnetConfig();
          const t0 = Date.now();
          const submitted = await submitSolanaDevnetMemo({
            config,
            rootHash,
            proofCount: slice.length,
            createdAtIso: now.toISOString(),
          });
          console.info(`[anchor] devnet memo submit+confirm completed in ${Date.now() - t0}ms`);
          txSignature = submitted.tx_signature;
          explorerUrl = submitted.explorer_url;
          walletPublicKey = submitted.wallet_public_key;
          confirmationStatus = submitted.confirmation_status;
          anchoredAt = new Date(submitted.anchored_at);
          onChainSlot = submitted.on_chain_slot;
          if (ANCHOR_DEBUG) {
            console.info(
              "[anchor] devnet anchor confirmed",
              JSON.stringify({
                root_hash: rootHash,
                proof_count: slice.length,
                wallet_public_key: walletPublicKey,
                tx_signature: txSignature,
                confirmation_status: confirmationStatus,
              }),
            );
          }
        } catch (error) {
          if (error instanceof SolanaAnchorConfirmationPendingError) {
            const p = error.partial;
            nextStatus = "submitted";
            txSignature = p.tx_signature;
            explorerUrl = p.explorer_url;
            walletPublicKey = p.wallet_public_key;
            confirmationStatus = "confirmation_pending";
            anchoredAt = new Date(p.anchored_at);
            onChainSlot = p.on_chain_slot;
            errorMessage = null;
            rpcFailureStep = null;
            console.warn(
              `[anchor] devnet tx submitted; confirmation pending sig=${p.tx_signature} detail=${p.last_error_message}`,
            );
          } else if (error instanceof SolanaAnchorRpcError) {
            nextStatus = "failed";
            rpcFailureStep = error.failureStep;
            errorMessage = error.message;
            confirmationStatus = null;
            if (ANCHOR_DEBUG) {
              console.warn(
                "[anchor] devnet anchor failed (rpc)",
                JSON.stringify({ root_hash: rootHash, step: rpcFailureStep }),
              );
            }
          } else {
            nextStatus = "failed";
            const msg = error instanceof Error ? error.message : String(error);
            errorMessage = msg;
            confirmationStatus = null;
            if (/pending/i.test(msg)) {
              console.warn(`[anchor] ${msg}`);
            }
            if (ANCHOR_DEBUG) {
              console.warn(
                "[anchor] devnet anchor failed",
                JSON.stringify({
                  root_hash: rootHash,
                  proof_count: slice.length,
                  error_message: errorMessage,
                }),
              );
            }
          }
        }
      }
    }

    const externalAttested =
      coordinatorEffective === "solana_devnet" &&
      resolvedMode === "solana-devnet" &&
      nextStatus !== "failed" &&
      Boolean(txSignature);

    const proofAnchorState: "confirmed" | "failed" | "submitted" =
      nextStatus === "confirmed" ? "confirmed" : nextStatus === "submitted" ? "submitted" : "failed";
    await db.transaction(async (tx) => {
      await tx.insert(anchorBatches).values({
        id: batchId,
        batchHash,
        rootHash,
        proofCount: slice.length,
        chainFamily: SOLANA_CHAIN_FAMILY,
        chainName: chainNameForRow,
        anchorMode: persistAnchorMode,
        cluster: clusterForRow,
        txRef: txSignature,
        txSignature,
        explorerUrl,
        walletPublicKey,
        confirmationStatus,
        anchorPayload: payload,
        simulatedSignature: simSig,
        simulatedSlot: simSlot,
        simulatedCommitment: simCommitment,
        externalAttested,
        status: nextStatus,
        errorMessage,
        onChainSlot,
        rpcFailureStep,
        createdAt: now,
        updatedAt: now,
        anchoredAt,
      });
      for (let i = 0; i < slice.length; i += 1) {
        await tx.insert(anchorBatchItems).values({
          batchId,
          ordinal: i,
          proofId: slice[i]!.proofId,
        });
      }
      await tx
        .update(proofUnits)
        .set({
          anchorBatchId: batchId,
          anchorState: proofAnchorState,
        })
        .where(inArray(proofUnits.proofId, proofIds));
    });

    batchesCreated += 1;
  }

  return { batchesCreated };
}
