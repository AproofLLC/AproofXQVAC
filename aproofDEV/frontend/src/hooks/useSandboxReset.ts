import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, apiFetch } from "../api/client";
import { SANDBOX_RESET_PATH } from "../api/sandbox-paths";
import type { DemoSandboxAction, QvacSandboxDemoWireAction, SandboxResetInput } from "../types/sandbox-reset";
import { persistSandboxClientStateFromApiBody } from "../util/sandbox-bootstrap-storage";
import { buildSandboxResetRequestBody } from "../util/sandbox-reset-request-body";

export type { DemoSandboxAction, QvacSandboxDemoWireAction, SandboxResetInput };

/**
 * Clears testnet generated data or appends deterministic scenario events (cookie session).
 * Full mode returns the demo to an empty prepared workspace; targeted mode appends one rail scenario.
 */
export function useSandboxReset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SandboxResetInput) => {
      const demo_rail = input.mode === "targeted" ? String(input.demo_rail ?? "").trim() : "";
      if (input.mode === "targeted" && !demo_rail) {
        return Promise.reject(
          new Error("Targeted replay requires demo_rail (internal API mode). Use QVAC demo controls for this repository."),
        );
      }
      const body = buildSandboxResetRequestBody(input);
      if (import.meta.env.DEV) {
        const b = body as Record<string, unknown>;
        console.debug("[sandbox/reset] POST body", {
          template: b.template,
          demo_action: b.demo_action,
          demo_rail_present: Object.prototype.hasOwnProperty.call(b, "demo_rail"),
        });
      }
      return apiFetch<unknown>(SANDBOX_RESET_PATH, {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    onError: (error, variables) => {
      if (import.meta.env.DEV) {
        if (error instanceof ApiError && error.details) {
          console.error("[sandbox/reset] mutation failed", { variables, ...error.details });
        } else {
          console.error("[sandbox/reset] mutation failed", { variables, error });
        }
      }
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
          return Array.isArray(k) && k[0] === "settings";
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
      await qc.invalidateQueries({ queryKey: ["session"] });
      await qc.invalidateQueries({ queryKey: ["subjects"] });
      await qc.invalidateQueries({ queryKey: ["qvac-integration-status"] });
      await qc.invalidateQueries({ queryKey: ["qvac-anchor-diagnostics"] });
    },
  });
}
