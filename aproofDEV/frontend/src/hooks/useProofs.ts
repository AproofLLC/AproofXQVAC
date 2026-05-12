import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import type { PageMeta, ProofListItem } from "../api/types";

export function useProofs(subjectId: string | undefined, limit = 100, offset = 0) {
  return useQuery({
    queryKey: ["proofs", subjectId, limit, offset],
    queryFn: () =>
      apiFetch<{ items: ProofListItem[]; page: PageMeta }>(
        `/subjects/${subjectId}/proofs?limit=${limit}&offset=${offset}`,
      ),
    enabled: Boolean(subjectId),
    // Proofs tab is the "truth center" and must not serve a 15s-fresh stale snapshot after demo ingests.
    staleTime: 0,
    refetchOnMount: "always",
  });
}
