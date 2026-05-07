import type { Db } from "../db/client.js";
import { runSandboxAnchorCoordinatorForSubject } from "./sandbox-anchor-coordinator.js";

const tails = new Map<string, Promise<unknown>>();

/**
 * Per-subject queue so concurrent anchor coordinator runs (e.g. local-mode timeout + background finish)
 * do not interleave and create duplicate batches.
 */
export function runSandboxAnchorCoordinatorSerialized(
  db: Db,
  params: { subjectId: string; organizationId: string; environmentId: string },
): Promise<{ batchesCreated: number }> {
  const key = `${params.organizationId}:${params.environmentId}:${params.subjectId}`;
  const prev = tails.get(key) ?? Promise.resolve();
  const run = prev
    .catch(() => {})
    .then(() => runSandboxAnchorCoordinatorForSubject(db, params));
  tails.set(key, run);
  return run;
}

export const QVAC_LOCAL_ANCHOR_COORDINATOR_BUDGET_MS = 2000;
