import type { QueryClient } from "@tanstack/react-query";
import type { ProofDetailEnvelope } from "../api/types";

/**
 * After a QVAC scenario, Solana anchoring may finish asynchronously. Poll proof detail + list briefly
 * so anchor_status / tx fields update without a full page reload.
 */
export function scheduleQvacAnchorMetadataPoll(
  qc: QueryClient,
  subjectId: string,
  proofId: string,
  opts?: { ms?: number; intervalMs?: number },
): void {
  const ms = opts?.ms ?? 20_000;
  const intervalMs = opts?.intervalMs ?? 1500;
  void (async () => {
    const deadline = Date.now() + ms;
    await qc.refetchQueries({ queryKey: ["proof", proofId] });
    await qc.refetchQueries({ queryKey: ["proofs", subjectId, 100, 0] });
    while (Date.now() < deadline) {
      const d = qc.getQueryData<ProofDetailEnvelope>(["proof", proofId]);
      const st = d?.product_proof?.anchor_status;
      if (st === "anchored" || st === "anchor_failed") return;
      await new Promise((r) => setTimeout(r, intervalMs));
      await qc.refetchQueries({ queryKey: ["proof", proofId] });
      await qc.refetchQueries({ queryKey: ["proofs", subjectId, 100, 0] });
    }
  })();
}
