import { describe, expect, it } from "vitest";
import { evaluateQvacSandboxBaseline, QVAC_SANDBOX_BASELINE } from "./qvac-sandbox-baseline.js";

const cleanFlat: Record<string, unknown> = {
  model_runtime: "qvac",
  qvac_sdk: true,
  execution_mode: "local",
  capability: "llm_inference",
  cloud_ai_used: false,
  api_key_used: false,
  data_left_device: false,
  device_runtime: "sandbox_local_runtime",
  runtime_access_scope: "local_device",
  external_api_credentials_present: false,
  runtime_state: "available",
  inference_completed: true,
  error_state: false,
  model_provider: "tether_qvac",
  model_execution_target: "on_device",
  retrieval_mode: "local_only",
  remote_retrieval_used: false,
  external_vector_db_used: false,
  canonical_event_version: "aproof_qvac_sandbox_v1",
  hash_input_stable: true,
  replay_safe: true,
  external_cloud_dependency: false,
  centralized_ai_gateway_used: false,
  data_egress_detected: false,
};

const failureFlat: Record<string, unknown> = {
  ...cleanFlat,
  cloud_ai_used: true,
  api_key_used: true,
  data_left_device: true,
  external_api_credentials_present: true,
  remote_retrieval_used: true,
  external_vector_db_used: true,
  external_cloud_dependency: true,
  centralized_ai_gateway_used: true,
  data_egress_detected: true,
};

describe("QVAC_SANDBOX_BASELINE", () => {
  it("exports expected id, mode, tags, and seven angles", () => {
    expect(QVAC_SANDBOX_BASELINE.baseline_id).toBe("qvac_local_first_sandbox_baseline");
    expect(QVAC_SANDBOX_BASELINE.enforcement_mode).toBe("hardwired_demo");
    expect([...QVAC_SANDBOX_BASELINE.required_policy_tags]).toEqual([
      "qvac_local_first",
      "qvac_sovereignty_ok",
    ]);
    expect([...QVAC_SANDBOX_BASELINE.angles.policy_integrity.required_tags]).toEqual([
      "qvac_local_first",
      "qvac_sovereignty_ok",
    ]);
    expect(Object.keys(QVAC_SANDBOX_BASELINE.angles).length).toBe(7);
    expect(Object.keys(QVAC_SANDBOX_BASELINE.angles).sort()).toEqual(
      [
        "cross_system_integrity",
        "deterministic_integrity",
        "identity_access_integrity",
        "model_identity_integrity",
        "operational_integrity",
        "policy_integrity",
        "retrieval_integrity",
      ].sort(),
    );
  });

  it("clean payload passes all seven angle checks", () => {
    const r = evaluateQvacSandboxBaseline(cleanFlat);
    expect(r.passed).toBe(true);
    expect(r.failed_angles).toEqual([]);
    expect(r.failure_message).toBeNull();
    for (const ar of Object.values(r.angle_results)) {
      expect(ar.passed).toBe(true);
      expect(ar.missing_or_invalid_fields.length).toBe(0);
    }
  });

  it("failure payload fails expected angles and lists invalid sovereignty fields", () => {
    const r = evaluateQvacSandboxBaseline(failureFlat);
    expect(r.passed).toBe(false);
    expect(r.failure_message).toBe("QVAC local-first sovereignty violation detected");
    expect(r.failed_angles.length).toBeGreaterThan(0);
    expect(r.failed_angles).toContain("policy_integrity");
    expect(r.failed_angles).toContain("identity_access_integrity");
    expect(r.failed_angles).toContain("retrieval_integrity");
    expect(r.failed_angles).toContain("cross_system_integrity");

    const policy = r.angle_results.policy_integrity!;
    expect(policy.missing_or_invalid_fields).toEqual(
      expect.arrayContaining(["cloud_ai_used", "api_key_used", "data_left_device"]),
    );
    expect(r.angle_results.identity_access_integrity!.missing_or_invalid_fields).toContain(
      "external_api_credentials_present",
    );
    expect(r.angle_results.retrieval_integrity!.missing_or_invalid_fields).toEqual(
      expect.arrayContaining(["remote_retrieval_used", "external_vector_db_used"]),
    );
    expect(r.angle_results.cross_system_integrity!.missing_or_invalid_fields).toEqual(
      expect.arrayContaining([
        "external_cloud_dependency",
        "centralized_ai_gateway_used",
        "data_egress_detected",
      ]),
    );
  });
});
