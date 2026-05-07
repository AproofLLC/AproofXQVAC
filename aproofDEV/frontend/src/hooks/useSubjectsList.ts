import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import type { PageMeta, Subject } from "../api/types";

export function useSubjectsList(
  limit = 100,
  offset = 0,
  enabled = true,
  /** When set, isolates React Query cache per workspace so stale subject ids cannot cross sessions. */
  scope?: { organizationId: string; environmentId: string } | null,
) {
  return useQuery({
    queryKey: ["subjects", limit, offset, scope?.organizationId, scope?.environmentId],
    queryFn: () =>
      apiFetch<{ items: Subject[]; page: PageMeta }>(`/subjects?limit=${limit}&offset=${offset}`),
    enabled: enabled && !!scope?.organizationId && !!scope?.environmentId,
  });
}
