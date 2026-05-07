import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import type { BaselinesListResponse } from "../api/types";

export type BaselinesQueryData = BaselinesListResponse;

export function useAngles(subjectId: string | undefined) {
  return useQuery({
    queryKey: ["baselines", subjectId],
    queryFn: async () => {
      const res = await apiFetch<BaselinesListResponse>(`/subjects/${subjectId}/baselines`);
      return {
        baselines: res.baselines ?? [],
        qvac_sandbox_baseline: res.qvac_sandbox_baseline,
      } satisfies BaselinesQueryData;
    },
    enabled: Boolean(subjectId),
    /** Baselines must track subject switches and external edits; avoid stale tab paint. */
    staleTime: 0,
    refetchOnMount: "always",
  });
}
