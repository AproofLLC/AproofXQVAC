import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import type { Session } from "../api/types";
import { clearSandboxClientState } from "../util/sandbox-bootstrap-storage";

export function useSignOut() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean }>("/auth/sign-out", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    onSuccess: async () => {
      clearSandboxClientState();
      qc.setQueryData<Session | null>(["session"], null);
      // Match sandbox reset: same subject id can return after a new session (e.g. QVAC); avoid stale reads.
      qc.removeQueries({ queryKey: ["overview"] });
      qc.removeQueries({ queryKey: ["proofs"] });
      qc.removeQueries({ queryKey: ["events"] });
      qc.removeQueries({ queryKey: ["failures"] });
      qc.removeQueries({ queryKey: ["lineages"] });
      qc.removeQueries({ queryKey: ["baselines"] });
      qc.removeQueries({ queryKey: ["baseline"] });
      qc.removeQueries({ queryKey: ["proof"] });
      qc.removeQueries({ queryKey: ["failure"] });
      qc.removeQueries({ queryKey: ["lineage"] });
      qc.removeQueries({ queryKey: ["demo-state"] });
      qc.removeQueries({ queryKey: ["subject-user-log-summary"] });
      qc.removeQueries({ queryKey: ["subject-user-logs"] });
      qc.removeQueries({ queryKey: ["qvac-integration-status"] });
      qc.removeQueries({ queryKey: ["qvac-anchor-diagnostics"] });
      qc.removeQueries({
        predicate: (q) => {
          const k = q.queryKey;
          return Array.isArray(k) && k[0] === "event";
        },
      });
      qc.removeQueries({
        predicate: (q) => {
          const k = q.queryKey;
          if (!Array.isArray(k) || k[0] !== "subjects") return false;
          const scope = k[2];
          return scope === "integration-status" || scope === "integration-bootstrap" || scope === "mappings";
        },
      });
      qc.removeQueries({
        predicate: (q) => {
          const k = q.queryKey;
          return Array.isArray(k) && k[0] === "devBackendHealth";
        },
      });
      qc.removeQueries({ queryKey: ["subjects"] });
      qc.removeQueries({
        predicate: (q) => {
          const k = q.queryKey;
          return Array.isArray(k) && k[0] === "settings";
        },
      });
      await qc.invalidateQueries({ queryKey: ["session"] });
    },
  });
}
