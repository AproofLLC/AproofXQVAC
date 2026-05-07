/**
 * Display-only mirror of APROOF `QVAC_SANDBOX_BASELINE.angles` for QVAC sandbox Baselines tab.
 * Used when API omits `qvac_sandbox_baseline` or per-angle specs — does not affect proof evaluation.
 *
 * @see APROOF/src/qvac/qvac-sandbox-baseline.ts
 */
import type { AngleSummary, QvacSandboxBaselineFromApi } from "../api/types";
import {
  QVAC_SANDBOX_BASELINE_ID,
  QVAC_SANDBOX_BASELINE_MODE,
  QVAC_SANDBOX_BASELINE_ANGLES_UI,
  QVAC_SANDBOX_EXTERNAL_KEY,
} from "./qvac-demo-ui";

/** Canonical seven-angle specs (same field values as backend). */
export const QVAC_HARDWIRED_ANGLE_SPECS = {
  policy_integrity: {
    required_tags: ["qvac_local_first", "qvac_sovereignty_ok"],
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
} satisfies QvacSandboxBaselineFromApi["angles"];

/** Full optional-envelope shape for merge with API (display only). */
export const QVAC_HARDWIRED_SANDBOX_ENVELOPE: QvacSandboxBaselineFromApi = {
  baseline_id: QVAC_SANDBOX_BASELINE_ID,
  enforcement_mode: QVAC_SANDBOX_BASELINE_MODE,
  subject_external_key: QVAC_SANDBOX_EXTERNAL_KEY,
  environment: "sandbox",
  angles: QVAC_HARDWIRED_ANGLE_SPECS,
};

function deepClone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/**
 * Resolve per-angle spec: API envelope → row metadata → local hardwired fallback.
 */
export function resolveQvacAngleSpec(
  angle: string,
  envelope: QvacSandboxBaselineFromApi | undefined | null,
  row: Pick<AngleSummary, "metadata">,
): Record<string, unknown> {
  const fromEnvelope = envelope?.angles?.[angle];
  if (fromEnvelope && typeof fromEnvelope === "object" && !Array.isArray(fromEnvelope)) {
    return deepClone(fromEnvelope) as Record<string, unknown>;
  }
  const meta = row.metadata?.qvac_angle_definition;
  if (meta && typeof meta === "object" && !Array.isArray(meta)) {
    return deepClone(meta) as Record<string, unknown>;
  }
  const fb = QVAC_HARDWIRED_ANGLE_SPECS[angle as keyof typeof QVAC_HARDWIRED_ANGLE_SPECS];
  if (fb && typeof fb === "object") {
    return deepClone(fb) as Record<string, unknown>;
  }
  return {};
}

/** Seven baseline rows when the API returns no `baselines` but the UI is QVAC (demo resilience). */
export function buildSyntheticQvacBaselineRows(
  envelope: QvacSandboxBaselineFromApi | undefined,
): AngleSummary[] {
  return QVAC_SANDBOX_BASELINE_ANGLES_UI.map((a) => {
    const spec = resolveQvacAngleSpec(a.id, envelope, { metadata: {} });
    return {
      angle: a.id,
      enabled: true,
      required: true,
      default_origin: "auto",
      config: {},
      baseline_present: true,
      baseline_summary: "QVAC hardwired sandbox baseline active",
      last_updated: null,
      baseline_version: 1,
      baseline_locked: false,
      evidence_sufficiency: "full",
      sources_state: "present",
      metadata: {
        baseline_id: envelope?.baseline_id ?? QVAC_HARDWIRED_SANDBOX_ENVELOPE.baseline_id,
        enforcement_mode: envelope?.enforcement_mode ?? QVAC_HARDWIRED_SANDBOX_ENVELOPE.enforcement_mode,
        subject_external_key: envelope?.subject_external_key ?? QVAC_HARDWIRED_SANDBOX_ENVELOPE.subject_external_key,
        environment: envelope?.environment ?? QVAC_HARDWIRED_SANDBOX_ENVELOPE.environment,
        qvac_angle_definition: spec,
      },
    };
  });
}

export function formatExpectedCell(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return value;
  if (typeof value === "boolean" || typeof value === "number") return String(value);
  return JSON.stringify(value);
}
