import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import { SANDBOX_SESSION_PATH } from "../api/sandbox-paths";
import { persistSandboxClientStateFromApiBody } from "../util/sandbox-bootstrap-storage";

export type SandboxSessionInput = {
  organization_name?: string;
  /** Deterministic scenario; omit for testnet session without seeded events. */
  template?: string;
};

export function useSandboxSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SandboxSessionInput = {}) => {
      const body: Record<string, unknown> = {
        organization_name: input.organization_name ?? "Sandbox Org",
      };
      if (input.template && input.template.trim().length > 0) {
        body.template = input.template.trim();
      }
      return apiFetch<unknown>(SANDBOX_SESSION_PATH, {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    onSuccess: async (data) => {
      persistSandboxClientStateFromApiBody(data);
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
      qc.removeQueries({
        predicate: (q) => {
          const k = q.queryKey;
          return Array.isArray(k) && k[0] === "settings";
        },
      });
      await qc.invalidateQueries({ queryKey: ["session"] });
      await qc.invalidateQueries({ queryKey: ["subjects"] });
      await qc.invalidateQueries({ queryKey: ["settings"] });
      await qc.invalidateQueries({ queryKey: ["qvac-integration-status"] });
      await qc.invalidateQueries({ queryKey: ["qvac-anchor-diagnostics"] });
    },
  });
}
