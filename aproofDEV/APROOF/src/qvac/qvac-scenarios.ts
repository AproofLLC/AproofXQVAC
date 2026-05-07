/**
 * Single source of truth for QVAC sandbox demo scenarios (payloads + expected outcomes).
 * HTTP layer sends only `template` + `demo_action`; backend materializes payloads from here.
 */

import type { AngleName } from "../product/product-proof.js";

export type QvacScenarioId = "clean_proof" | "failure_proof" | "runtime_upgrade" | "prepare_only";

export type QvacScenarioContract = {
  scenario_id: QvacScenarioId;
  label: string;
  /** Wire value for POST /sandbox/reset (except prepare_only uses demo_action or prepare_only flag). */
  demo_action: string;
  expected_proof_status: "all_pass" | "sovereignty_partial_fail";
  /** Angles that must be violated for failure_proof (pipeline + baseline aligned). */
  expected_failed_angles: readonly AngleName[];
  /** Angles that must stay conformant for failure_proof. */
  expected_passed_angles: readonly AngleName[];
  expected_violated_top_level_fields: readonly string[];
  lineage_note: string;
};

/** Failure scenario: only sovereignty-related angles fail; ops/model/deterministic stay clean. */
export const QVAC_FAILURE_EXPECTED_FAILED: readonly AngleName[] = [
  "policy_integrity",
  "identity_access_integrity",
  "retrieval_integrity",
  "cross_system_integrity",
];

export const QVAC_FAILURE_EXPECTED_PASSED: readonly AngleName[] = [
  "operational_integrity",
  "model_identity_integrity",
  "deterministic_integrity",
];

export const QVAC_FAILURE_VIOLATED_FIELDS: readonly string[] = [
  "cloud_ai_used",
  "api_key_used",
  "data_left_device",
  "external_api_credentials_present",
  "remote_retrieval_used",
  "external_vector_db_used",
  "external_cloud_dependency",
  "centralized_ai_gateway_used",
  "data_egress_detected",
];

/** Wire `demo_action` values the UI sends; used for persisted `qvac_demo_action` on sandbox payloads. */
export type QvacDemoWireActionKey = "clean_proof" | "failure_proof" | "runtime_upgrade";

/** Human + persistence fields merged into QVAC sandbox ingest payloads (not part of proof digest). */
export function qvacScenarioPresentationFields(action: QvacDemoWireActionKey): {
  qvac_demo_action: QvacDemoWireActionKey;
  qvac_scenario_label: string;
  qvac_scenario_summary: string;
  qvac_expected_lineage_behavior: "new_lineage_initial_version" | "preserve_lineage_increment_version";
} {
  switch (action) {
    case "clean_proof":
      return {
        qvac_demo_action: "clean_proof",
        qvac_scenario_label: "Clean Local Inference",
        qvac_scenario_summary: "QVAC local inference stayed on-device and local-first.",
        qvac_expected_lineage_behavior: "new_lineage_initial_version",
      };
    case "failure_proof":
      return {
        qvac_demo_action: "failure_proof",
        qvac_scenario_label: "Sovereignty Violation",
        qvac_scenario_summary: "Cloud/API/data egress violated the hardwired QVAC baseline.",
        qvac_expected_lineage_behavior: "new_lineage_initial_version",
      };
    case "runtime_upgrade":
      return {
        qvac_demo_action: "runtime_upgrade",
        qvac_scenario_label: "Runtime Upgrade",
        qvac_scenario_summary:
          "QVAC runtime upgraded while preserving lineage and local-first guarantees.",
        qvac_expected_lineage_behavior: "preserve_lineage_increment_version",
      };
  }
}

export const QVAC_SCENARIOS: Record<
  Exclude<QvacScenarioId, "prepare_only">,
  QvacScenarioContract
> = {
  clean_proof: {
    scenario_id: "clean_proof",
    label: "QVAC clean local inference",
    demo_action: "clean_proof",
    expected_proof_status: "all_pass",
    expected_failed_angles: [],
    expected_passed_angles: [
      "policy_integrity",
      "identity_access_integrity",
      "operational_integrity",
      "model_identity_integrity",
      "retrieval_integrity",
      "deterministic_integrity",
      "cross_system_integrity",
    ],
    expected_violated_top_level_fields: [],
    lineage_note: "Each targeted clean_proof clears prior generated state, then ingests one conformant event.",
  },
  failure_proof: {
    scenario_id: "failure_proof",
    label: "QVAC sovereignty violation",
    demo_action: "failure_proof",
    expected_proof_status: "sovereignty_partial_fail",
    expected_failed_angles: QVAC_FAILURE_EXPECTED_FAILED,
    expected_passed_angles: QVAC_FAILURE_EXPECTED_PASSED,
    expected_violated_top_level_fields: QVAC_FAILURE_VIOLATED_FIELDS,
    lineage_note: "Each targeted failure_proof clears prior generated state, then ingests one violation event.",
  },
  runtime_upgrade: {
    scenario_id: "runtime_upgrade",
    label: "Runtime Upgrade",
    demo_action: "runtime_upgrade",
    expected_proof_status: "all_pass",
    expected_failed_angles: [],
    expected_passed_angles: [
      "policy_integrity",
      "identity_access_integrity",
      "operational_integrity",
      "model_identity_integrity",
      "retrieval_integrity",
      "deterministic_integrity",
      "cross_system_integrity",
    ],
    expected_violated_top_level_fields: [],
    lineage_note: "Requires an existing canonical event; reuses event_lineage_id and artifact_id, increments event_version.",
  },
};
