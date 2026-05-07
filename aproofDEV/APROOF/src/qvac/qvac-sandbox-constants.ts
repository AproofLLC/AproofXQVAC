import { sandboxScopedUuid } from "../http/sandbox-deterministic-uuid.js";

/** Stable sandbox demo identity for QVAC (external_key / subject_id label in API). */
export const QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY = "qvac_local_ai_runtime";

export const QVAC_SANDBOX_DISPLAY_NAME = "QVAC Local AI Runtime";

/** Hardwired QVAC sandbox baseline id (must match {@link QVAC_SANDBOX_BASELINE} in qvac-sandbox-baseline). */
export const QVAC_SANDBOX_BASELINE_ID = "qvac_local_first_sandbox_baseline";

/** Session template key for the packaged QVAC demo workspace. */
export const QVAC_SANDBOX_TEMPLATE = "qvac_sandbox_demo";

/** Deterministic DB primary key for the QVAC sandbox subject in a given environment. */
export function qvacSandboxSubjectInternalId(environmentId: string): string {
  return sandboxScopedUuid(environmentId, QVAC_SANDBOX_TEMPLATE, QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY);
}

/** Optional signals from DB rows or proof/event metadata (coordinator / reads). */
export type QvacSandboxSubjectHints = {
  baselineId?: string | null;
  qvacHardwiredBaseline?: boolean;
  /** DB `environments.mode` (testnet | staging | production). */
  environmentMode?: string | null;
  /** DB `environments.name` — match `"sandbox"` for packaged demo workspaces. */
  environmentName?: string | null;
  /** From payload / baseline — model runtime tag (e.g. `qvac`). */
  modelRuntime?: string | null;
};

/**
 * True for the packaged QVAC sandbox demo subject. Matches `external_key`, stable external id
 * string, deterministic per-environment subject UUID, hardwired baseline, or sandbox+QVAC env hints.
 */
export function isQvacSandboxSubject(
  externalKey: string | null | undefined,
  subjectId: string,
  environmentId?: string,
  hints?: QvacSandboxSubjectHints,
): boolean {
  if (externalKey === QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY || subjectId === QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY) {
    return true;
  }
  if (environmentId && subjectId === qvacSandboxSubjectInternalId(environmentId)) {
    return true;
  }
  if (hints?.baselineId === QVAC_SANDBOX_BASELINE_ID) {
    return true;
  }
  if (hints?.qvacHardwiredBaseline === true) {
    return true;
  }
  const envName = hints?.environmentName?.trim().toLowerCase() ?? "";
  const runtime = hints?.modelRuntime?.trim().toLowerCase() ?? "";
  if (envName === "sandbox" && runtime === "qvac") {
    return true;
  }
  return false;
}
