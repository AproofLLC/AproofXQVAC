import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiError, apiFetch } from "../api/client";
import type { SubjectOverview } from "../api/types";
import type { DemoScenarioActionKind } from "../constants/demo-scenario";
import type { DemoLastActionKind } from "../util/demo-last-action";
import { ensureQvacSandboxSession } from "../util/ensure-qvac-sandbox-session";
import { refetchSubjectScopedQueries } from "../util/refetch-subject-scoped-queries";
import { scheduleQvacAnchorMetadataPoll } from "../util/qvac-anchor-poll";
import { resolveSubjectIdAfterSandboxMutation } from "../util/sandbox-reset-subject-resolver";
import {
  useSandboxReset,
  type DemoSandboxAction,
  type SandboxResetInput,
} from "./useSandboxReset";
import { useSandboxSession } from "./useSandboxSession";

function userFacingDemoError(err: unknown): string {
  if (err instanceof ApiError) {
    const code = err.code && err.code !== "HTTP_ERROR" ? err.code : null;
    const base = code ? `${code}: ${err.message}` : err.message;
    const j = err.details?.responseJson as
      | { error?: { code?: string; message?: string; stage?: string } }
      | undefined;
    if (code === "QVAC_SANDBOX_RESET_FAILED" && j?.error?.stage) {
      return `${base} (stage: ${j.error.stage})`;
    }
    if (j?.error?.message && j.error.message !== err.message) {
      return `${base} (${j.error.message})`;
    }
    return base;
  }
  if (err instanceof Error) {
    const m = err.message;
    if (m.length > 200) return "Something went wrong. Try again.";
    return m;
  }
  return "Something went wrong. Try again.";
}

type OrchestrationParams = {
  demoRail: string;
  subjectId: string;
  onSubjectChange: (id: string) => void;
  setActiveTab: (tab: string) => void;
  bumpDetailPane: () => void;
  /**
   * Fires after overview is read so status + last line always match (same snapshot as the engine).
   */
  onDemoScenarioResolved?: (overview: SubjectOverview, kind: DemoLastActionKind) => void;
  /** Fires synchronously before POST /sandbox/reset (prepare_only) is sent. */
  onPrepareResetStart?: () => void;
  /** Fires when prepare-only reset finishes (`ok` true only when mutation + refetch path succeeded). */
  onPrepareResetSettled?: (ok: boolean) => void;
  /** QVAC-only: before a targeted clean/failure ingest POST is sent. */
  onQvacScenarioStart?: () => void;
};

/**
 * Single place for demo sandbox handshake: mutation → subject list refetch → reconcile IDs from API/map →
 * refetch subject-scoped queries → tab + detail pane updates.
 */
export function useDemoShellOrchestration(params: OrchestrationParams) {
  const qc = useQueryClient();
  const reset = useSandboxReset();
  const sandboxSession = useSandboxSession();
  const [orchestrationHint, setOrchestrationHint] = useState<string | null>(null);
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const primeProofsList = useCallback(
    async (resolvedSubjectId: string) => {
      try {
        const limit = 100;
        const offset = 0;
        // React Query default staleTime is 15s; if the Proofs list query already exists and is "fresh"
        // it can return cached (stale) rows even after a scenario ingests a new proof.
        // Remove the exact list query first so the next fetch is guaranteed to hit the network.
        qc.removeQueries({ queryKey: ["proofs", resolvedSubjectId, limit, offset] });
        const data = await qc.fetchQuery({
          queryKey: ["proofs", resolvedSubjectId, limit, offset],
          queryFn: () => apiFetch<{ items: unknown[]; page: { total: number; limit: number; offset: number } }>(
            `/subjects/${resolvedSubjectId}/proofs?limit=${limit}&offset=${offset}`,
          ),
          staleTime: 0,
        });
        qc.setQueryData(["proofs", resolvedSubjectId, limit, offset], data);
      } catch {
        // Non-fatal: the Proofs tab will refetch on mount; this only prevents stale list after runtime upgrade.
      }
    },
    [qc],
  );

  const recordResolvedOutcome = useCallback(
    async (resolvedSubjectId: string, kind: DemoLastActionKind) => {
      const cb = paramsRef.current.onDemoScenarioResolved;
      if (!cb) return;
      try {
        const ov = await qc.fetchQuery({
          queryKey: ["overview", resolvedSubjectId],
          queryFn: () => apiFetch<SubjectOverview>(`/subjects/${resolvedSubjectId}/overview`),
        });
        qc.setQueryData(["overview", resolvedSubjectId], ov);
        cb(ov, kind);
      } catch {
        /* ignore */
      }
    },
    [qc],
  );

  const runTargeted = useCallback(
    async (demo_action: DemoSandboxAction, _successMessage: string, kind: DemoScenarioActionKind) => {
      const { demoRail, subjectId, onSubjectChange, setActiveTab } = paramsRef.current;
      setOrchestrationHint("Running scenario…");
      try {
        const data = await reset.mutateAsync({
          mode: "targeted",
          demo_rail: demoRail,
          demo_action,
        });
        setOrchestrationHint("Rebinding subject state…");
        await qc.refetchQueries({ queryKey: ["subjects", 100, 0] });
        const resolved = resolveSubjectIdAfterSandboxMutation(data, {
          mode: "targeted",
          demoRail,
          priorSubjectId: subjectId,
        });
        if (resolved !== subjectId) {
          onSubjectChange(resolved);
        }
        setOrchestrationHint(
          kind === "clean_proof"
            ? "Refreshing proofs…"
            : kind === "failure"
              ? "Updating failure view…"
              : "Refreshing traceability…",
        );
        await refetchSubjectScopedQueries(qc, resolved);
        // Runtime Upgrade lands on Traceability; ensure Proofs list is also primed so it shows v1+v2 immediately.
        await primeProofsList(resolved);
        const tab =
          kind === "clean_proof" ? "proofs" : kind === "failure" ? "failures" : "traceability";
        setActiveTab(tab);
        await recordResolvedOutcome(resolved, kind);
        toast.success("Workspace updated.");
      } catch (e) {
        toast.error(userFacingDemoError(e));
      } finally {
        setOrchestrationHint(null);
      }
    },
    [qc, reset, recordResolvedOutcome],
  );

  const ensureSession = useCallback(async () => {
    await ensureQvacSandboxSession(qc, (input) => sandboxSession.mutateAsync(input));
  }, [qc, sandboxSession]);

  const runQvacTargeted = useCallback(
    async (demo_action: "clean_proof" | "failure_proof" | "runtime_upgrade", kind: DemoScenarioActionKind) => {
      const { subjectId, onSubjectChange, setActiveTab, demoRail } = paramsRef.current;
      paramsRef.current.onQvacScenarioStart?.();
      setOrchestrationHint(
        demo_action === "clean_proof"
          ? "Running clean proof…"
          : demo_action === "failure_proof"
            ? "Running failure proof…"
            : "Recording runtime upgrade…",
      );
      try {
        await ensureSession();
        const data = await reset.mutateAsync({
          mode: "qvac_sandbox",
          demo_action,
        });
        setOrchestrationHint("Rebinding subject state…");
        await qc.refetchQueries({ queryKey: ["subjects", 100, 0] });
        const resolved = resolveSubjectIdAfterSandboxMutation(data, {
          mode: "qvac_sandbox",
          demoRail,
          priorSubjectId: subjectId,
        });
        if (resolved !== subjectId) {
          onSubjectChange(resolved);
        }
        setOrchestrationHint(
          kind === "clean_proof"
            ? "Refreshing proofs…"
            : kind === "failure"
              ? "Updating failure view…"
              : "Refreshing traceability…",
        );
        await refetchSubjectScopedQueries(qc, resolved);
        // Critical for QVAC: Proofs tab may be unvisited/unmounted when Runtime Upgrade finishes (landing on Traceability).
        // If the Proofs list query was never created, refetchQueries() cannot populate it; prime it explicitly.
        await primeProofsList(resolved);
        const tab =
          kind === "clean_proof" ? "proofs" : kind === "failure" ? "failures" : "traceability";
        setActiveTab(tab);
        await recordResolvedOutcome(resolved, kind);
        const resetBody = data && typeof data === "object" ? (data as Record<string, unknown>) : null;
        const pid =
          typeof resetBody?.qvac_demo_primary_proof_id === "string" ? resetBody.qvac_demo_primary_proof_id : null;
        if (pid) scheduleQvacAnchorMetadataPoll(qc, resolved, pid);
        toast.success(
          kind === "clean_proof"
            ? "Clean proof recorded."
            : kind === "failure"
              ? "Failure scenario recorded."
              : "Runtime upgrade recorded.",
        );
      } catch (e) {
        toast.error(userFacingDemoError(e));
      } finally {
        setOrchestrationHint(null);
      }
    },
    [qc, reset, recordResolvedOutcome, ensureSession, primeProofsList],
  );

  const runResetDemo = useCallback(async () => {
    const {
      subjectId,
      onSubjectChange,
      setActiveTab,
      bumpDetailPane,
      demoRail,
      onPrepareResetStart,
      onPrepareResetSettled,
    } = paramsRef.current;
    onPrepareResetStart?.();
    setOrchestrationHint("Resetting QVAC sandbox…");
    let ok = false;
    try {
      await ensureSession();
      const data = await reset.mutateAsync({
        mode: "qvac_sandbox",
        demo_action: "prepare_only",
      });
      setOrchestrationHint("Rebinding subject state…");
      await qc.refetchQueries({ queryKey: ["subjects", 100, 0] });
      const resolved = resolveSubjectIdAfterSandboxMutation(data, {
        mode: "qvac_sandbox",
        demoRail,
        priorSubjectId: subjectId,
      });
      if (resolved !== subjectId) {
        onSubjectChange(resolved);
      }
      setOrchestrationHint("Refreshing demo workspace…");
      await refetchSubjectScopedQueries(qc, resolved);
      setActiveTab("overview");
      bumpDetailPane();
      await recordResolvedOutcome(resolved, "prepare_reset");
      toast.success("Demo reset — ready for clean or failure scenarios.");
      ok = true;
    } catch (e) {
      toast.error(userFacingDemoError(e));
    } finally {
      onPrepareResetSettled?.(ok);
      setOrchestrationHint(null);
    }
  }, [qc, reset, recordResolvedOutcome, ensureSession]);

  const busy =
    reset.isPending ||
    sandboxSession.isPending ||
    orchestrationHint !== null;

  return {
    runTargeted,
    runQvacCleanProof: () => runQvacTargeted("clean_proof", "clean_proof"),
    runQvacFailureProof: () => runQvacTargeted("failure_proof", "failure"),
    runQvacRuntimeUpgrade: () => runQvacTargeted("runtime_upgrade", "version_update"),
    runResetDemo,
    orchestrationHint,
    busy,
    pendingKey: reset.isPending ? (reset.variables as SandboxResetInput | null) ?? null : null,
  };
}
