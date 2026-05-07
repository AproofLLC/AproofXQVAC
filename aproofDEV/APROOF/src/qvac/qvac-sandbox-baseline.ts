/**
 * Hardwired QVAC sandbox baseline metadata + pre-flight evaluation for demo clarity only.
 * Final proof outcomes are always produced by the normal seven-angle pipeline via processEvent.
 */

import type { AngleName } from "../product/product-proof.js";
import type { AngleBaseline } from "../baselines/baseline-registry.js";
import { BASELINE_ANGLES } from "../baselines/baseline-registry.js";
import { QVAC_SANDBOX_BASELINE_ID, QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY } from "./qvac-sandbox-constants.js";

export const QVAC_SANDBOX_BASELINE = {
  baseline_id: QVAC_SANDBOX_BASELINE_ID,
  subject_external_key: QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY,
  subject_type: "service",
  environment: "sandbox",
  enforcement_mode: "hardwired_demo",
  failure_message: "QVAC local-first sovereignty violation detected",
  required_policy_tags: ["qvac_local_first", "qvac_sovereignty_ok"] as const,
  angles: {
    policy_integrity: {
      required_tags: ["qvac_local_first", "qvac_sovereignty_ok"] as const,
      requires: {
        model_runtime: "qvac",
        qvac_sdk: true,
        execution_mode: "local",
        cloud_ai_used: false,
        api_key_used: false,
        data_left_device: false,
      },
    },
    identity_access_integrity: {
      requires: {
        device_runtime: "sandbox_local_runtime",
        runtime_access_scope: "local_device",
        external_api_credentials_present: false,
      },
    },
    operational_integrity: {
      requires: {
        runtime_state: "available",
        inference_completed: true,
        error_state: false,
      },
    },
    model_identity_integrity: {
      requires: {
        model_runtime: "qvac",
        model_provider: "tether_qvac",
        model_execution_target: "on_device",
      },
    },
    retrieval_integrity: {
      requires: {
        retrieval_mode: "local_only",
        remote_retrieval_used: false,
        external_vector_db_used: false,
      },
    },
    deterministic_integrity: {
      requires: {
        canonical_event_version: "aproof_qvac_sandbox_v1",
        hash_input_stable: true,
        replay_safe: true,
      },
    },
    cross_system_integrity: {
      requires: {
        external_cloud_dependency: false,
        centralized_ai_gateway_used: false,
        data_egress_detected: false,
      },
    },
  },
} as const;

export type QvacSandboxAngleName = keyof typeof QVAC_SANDBOX_BASELINE.angles;

export type QvacSandboxAngleResult = {
  passed: boolean;
  missing_or_invalid_fields: string[];
  expected: Record<string, unknown>;
  actual: Record<string, unknown>;
};

export type QvacSandboxBaselineEvaluation = {
  passed: boolean;
  baseline_id: typeof QVAC_SANDBOX_BASELINE.baseline_id;
  enforcement_mode: typeof QVAC_SANDBOX_BASELINE.enforcement_mode;
  angle_results: Record<string, QvacSandboxAngleResult>;
  failed_angles: string[];
  failure_message: string | null;
};

function readScalar(payload: Record<string, unknown>, key: string): unknown {
  if (Object.prototype.hasOwnProperty.call(payload, key)) return payload[key];
  return undefined;
}

function isEqual(a: unknown, b: unknown): boolean {
  return a === b;
}

function evaluateAngleRequires(
  requires: Record<string, unknown>,
  payload: Record<string, unknown>,
): { passed: boolean; missing_or_invalid_fields: string[]; actual: Record<string, unknown> } {
  const missing_or_invalid_fields: string[] = [];
  const actual: Record<string, unknown> = {};
  for (const [field, expected] of Object.entries(requires)) {
    const v = readScalar(payload, field);
    actual[field] = v ?? null;
    if (!isEqual(v, expected)) missing_or_invalid_fields.push(field);
  }
  return {
    passed: missing_or_invalid_fields.length === 0,
    missing_or_invalid_fields,
    actual,
  };
}

/**
 * Evaluates the seven-angle hardwired sandbox contract against top-level payload scalars.
 * Does not mutate `payload`.
 */
export function evaluateQvacSandboxBaseline(payload: Record<string, unknown>): QvacSandboxBaselineEvaluation {
  const angle_results: Record<string, QvacSandboxAngleResult> = {};
  const failed_angles: string[] = [];

  for (const angle of Object.keys(QVAC_SANDBOX_BASELINE.angles) as QvacSandboxAngleName[]) {
    const spec = QVAC_SANDBOX_BASELINE.angles[angle];
    const requires = spec.requires as Record<string, unknown>;
    const { passed, missing_or_invalid_fields, actual } = evaluateAngleRequires(requires, payload);
    angle_results[angle] = {
      passed,
      missing_or_invalid_fields,
      expected: { ...requires },
      actual,
    };
    if (!passed) failed_angles.push(angle);
  }

  const passed = failed_angles.length === 0;
  return {
    passed,
    baseline_id: QVAC_SANDBOX_BASELINE.baseline_id,
    enforcement_mode: QVAC_SANDBOX_BASELINE.enforcement_mode,
    angle_results,
    failed_angles,
    failure_message: passed ? null : QVAC_SANDBOX_BASELINE.failure_message,
  };
}

// ---- Pipeline / product-proof: hardwired baseline rows (replaces generic service-rail derivation) ----

/** True when sandbox ingest attached QVAC evaluation context (all QVAC sandbox demo events). */
export function isQvacSandboxDemoPayload(payload: unknown): boolean {
  if (payload === null || typeof payload !== "object") return false;
  return (
    typeof (payload as Record<string, unknown>).qvac_sandbox_baseline_context === "object" &&
    (payload as Record<string, unknown>).qvac_sandbox_baseline_context !== null
  );
}

function formatScalarMap(prefix: string, row: Record<string, unknown>): string {
  const keys = Object.keys(row).sort();
  const parts = keys.map((k) => `${k}=${JSON.stringify(row[k])}`);
  return `${prefix}: ${parts.join(", ")}`;
}

/** One `AngleBaseline` row per angle, always `present`, sourced from `QVAC_SANDBOX_BASELINE`. */
export function deriveQvacSandboxAngleBaselines(payload: Record<string, unknown>): Record<AngleName, AngleBaseline> {
  const evalResult = evaluateQvacSandboxBaseline(payload);
  const out = {} as Record<AngleName, AngleBaseline>;
  for (const angle of BASELINE_ANGLES) {
    const ar = evalResult.angle_results[angle]!;
    const spec = QVAC_SANDBOX_BASELINE.angles[angle as QvacSandboxAngleName];
    const requires = spec.requires as Record<string, unknown>;
    const requiredFields = Object.keys(requires).sort();
    out[angle] = {
      angle,
      subject_type: "service",
      baseline_present: true,
      baseline_status: "present",
      baseline_source: "qvac_hardwired",
      baseline_version: "hardwired_demo",
      baseline_rule_id: `${QVAC_SANDBOX_BASELINE.baseline_id}.${angle}`,
      required_fields: [...requiredFields],
      used_fields: [...requiredFields],
      missing_fields: [...ar.missing_or_invalid_fields].sort(),
      expected_summary: formatScalarMap("expected hardwired QVAC fields", ar.expected as Record<string, unknown>),
      actual_summary: formatScalarMap("observed payload fields", ar.actual as Record<string, unknown>),
      baseline_summary: `QVAC hardwired baseline ${QVAC_SANDBOX_BASELINE.baseline_id} (${angle}); mode=hardwired_demo; source=qvac_hardwired.`,
      baseline_data: {
        baseline_id: evalResult.baseline_id,
        baseline_mode: "hardwired_demo",
        baseline_source: "qvac_hardwired",
        baseline_type: "required",
        enforcement_mode: evalResult.enforcement_mode,
        expected: ar.expected,
        actual: ar.actual,
        compared_fields: requiredFields,
        changed_fields: [...ar.missing_or_invalid_fields].sort(),
      },
      derivation_trace: ["qvac_sandbox_demo_hardwired"],
    };
  }
  return out;
}

export function qvacSandboxAnglePassSummary(angle: AngleName, ar: QvacSandboxAngleResult): string {
  const exp = formatScalarMap("Expected", ar.expected as Record<string, unknown>);
  const act = formatScalarMap("Actual", ar.actual as Record<string, unknown>);
  return `QVAC ${angle}: conformant with ${QVAC_SANDBOX_BASELINE.baseline_id}. ${exp}. ${act}. reason_code=OK.`;
}

export function qvacSandboxAngleFailSummary(angle: AngleName, ar: QvacSandboxAngleResult): string {
  const violated = ar.missing_or_invalid_fields.length
    ? `Violated fields: ${ar.missing_or_invalid_fields.slice().sort().join(", ")}.`
    : "";
  return `QVAC ${angle}: sovereignty / hardwired baseline violation under ${QVAC_SANDBOX_BASELINE.baseline_id}. ${violated} ${QVAC_SANDBOX_BASELINE.failure_message}.`;
}
