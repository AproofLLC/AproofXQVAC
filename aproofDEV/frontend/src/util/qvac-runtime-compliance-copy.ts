/**
 * QVAC proof detail — short runtime-compliance copy per angle and synthesis blurb for the summary block.
 */
import type { ProductProof } from "../api/types";

export type RuntimeComplianceSummaryKind =
  | "all_conformant"
  | "mixed_outcomes"
  | "non_conformant"
  | "insufficient_data";

export const RUNTIME_COMPLIANCE_SYNTHESIS: Record<RuntimeComplianceSummaryKind, string> = {
  all_conformant:
    "All applicable seven-angle checks that ran for this proof reported conformant outcomes against the configured baselines. " +
    "That means the engine saw policy, access, operational, model, retrieval, determinism, and cross-system constraints hold " +
    "within the evidence it hashed—scoped to this event, not to production-wide certification.",
  mixed_outcomes:
    "At least one angle passed and at least one failed. Treat this proof as partially conformant: use the per-angle rows below " +
    "to see which baseline dimension broke and the recorded reason_code the engine attached.",
  non_conformant:
    "Every applicable angle that evaluated reported a non-conformant status. The proof still records what was verified; " +
    "use failure locators and reason codes to see where the run diverged from baseline expectations.",
  insufficient_data:
    "No applicable angle rows were available to summarize. Open the raw proof payload or re-run verification once the proof " +
    "includes evaluated angles.",
};

export function angleStatusIsConformant(status: string | null | undefined): boolean {
  const s = (status ?? "").trim().toLowerCase();
  if (!s) return false;
  return (
    s === "conformant" ||
    s === "verified" ||
    s === "pass" ||
    s === "ok" ||
    s === "sufficient" ||
    s === "clean"
  );
}

export function resolveRuntimeComplianceSummaryKind(pp: ProductProof): RuntimeComplianceSummaryKind {
  const applicable = (pp.angles ?? []).filter((a) => a.applicable);
  if (applicable.length === 0) return "insufficient_data";
  const pass = applicable.map((a) => angleStatusIsConformant(a.status));
  if (pass.every(Boolean)) return "all_conformant";
  if (pass.some(Boolean)) return "mixed_outcomes";
  return "non_conformant";
}

type AngleRuntimeCopy = {
  purpose: string;
  whyPass: string;
  passOutcome: string;
  failOutcome: string;
};

const DEFAULT_ANGLE_COPY: AngleRuntimeCopy = {
  purpose: "This angle records a deterministic baseline comparison from the proof engine for this event.",
  whyPass: "The engine reported a conformant outcome for this angle.",
  passOutcome: "Baseline comparison for this angle passed.",
  failOutcome: "Baseline comparison for this angle did not pass.",
};

/** Narrative per canonical angle id (backend `ProductAngleResult.angle`). */
const BY_ANGLE: Record<string, AngleRuntimeCopy> = {
  policy_integrity: {
    purpose:
      "Checks whether governance and policy tags on the run match what the subject’s proof contract requires—including rail, " +
      "retention posture, and required classifier hooks when enabled.",
    whyPass: "Policy tags and contract requirements lined up with the configured baseline.",
    passOutcome: "Policy / governance guardrails held for this verification.",
    failOutcome: "Policy or contract constraints were not satisfied for this run.",
  },
  identity_access_integrity: {
    purpose:
      "Validates caller identity, environment, and access context (subject, org, environment) against the expected baseline " +
      "for who may emit verified events.",
    whyPass: "Identity and access context matched the recorded baseline.",
    passOutcome: "Identity and access checks reported conformant.",
    failOutcome: "Identity or access context diverged from the baseline.",
  },
  operational_integrity: {
    purpose:
      "Examines operational health signals—timestamps, sequencing, dependency versions, and runtime flags the proof attaches " +
      "to ensure the run is internally coherent.",
    whyPass: "Operational fields were consistent with baseline expectations.",
    passOutcome: "Operational integrity checks passed.",
    failOutcome: "Operational signals indicate drift or inconsistency versus baseline.",
  },
  model_identity_integrity: {
    purpose:
      "Attests model / engine identity (provider, model id, quantization, adapter fingerprints) against what the baseline " +
      "defines for this subject.",
    whyPass: "Model identity fields matched the configured baseline.",
    passOutcome: "Model identity matched the expected definition.",
    failOutcome: "Model identity did not match the expected definition.",
  },
  retrieval_integrity: {
    purpose:
      "Where retrieval or tool wiring is in scope, confirms citations, tool traces, and grounding metadata align with " +
      "deterministic replay constraints.",
    whyPass: "Retrieval / tool trace fields satisfied the baseline.",
    passOutcome: "Retrieval integrity checks passed.",
    failOutcome: "Retrieval or tool trace checks failed baseline comparison.",
  },
  deterministic_integrity: {
    purpose:
      "Ensures hashed inputs and seed-stable fields are sufficient for reproducibility within the proof’s stated bounds.",
    whyPass: "Deterministic inputs and hashes were present and consistent.",
    passOutcome: "Deterministic integrity checks passed.",
    failOutcome: "Deterministic integrity checks failed—replay may not be stable.",
  },
  cross_system_integrity: {
    purpose:
      "Cross-checks external references, lineage links, and integration touchpoints so the proof’s story is consistent across " +
      "systems the event touches.",
    whyPass: "Cross-system references were consistent with baseline.",
    passOutcome: "Cross-system integrity checks passed.",
    failOutcome: "Cross-system references or lineage links failed baseline comparison.",
  },
};

export function angleRuntimeCopy(angle: string): AngleRuntimeCopy {
  return BY_ANGLE[angle] ?? {
    ...DEFAULT_ANGLE_COPY,
    purpose: `${DEFAULT_ANGLE_COPY.purpose} (angle: ${angle}).`,
  };
}
