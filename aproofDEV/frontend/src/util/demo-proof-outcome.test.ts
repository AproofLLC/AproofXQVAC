import { describe, expect, it } from "vitest";
import { getDemoProofOutcomePresentation } from "./demo-proof-outcome";

describe("getDemoProofOutcomePresentation", () => {
  it("prefers QVAC scenario copy over generic service-rail conformant wording", () => {
    const p = getDemoProofOutcomePresentation("service", {
      proof_status: "verified",
      failure_locator_summary: null,
      failed_angles: [],
      primary_failure_category: null,
      proof_sufficiency: "full",
      qvac_demo_action: "runtime_upgrade",
      qvac_scenario_label: "Runtime Upgrade",
      qvac_scenario_summary: "QVAC runtime upgraded while preserving lineage and local-first guarantees.",
      qvac_expected_lineage_behavior: "preserve_lineage_increment_version",
    });
    expect(p.headline).toBe("Runtime Upgrade");
    expect(p.subheadline).toMatch(/QVAC runtime upgraded/i);
    expect(p.subheadline).not.toMatch(/Service action satisfied/i);
    expect(p.baselineDetail).toMatch(/event_version incremented/i);
  });

  it("does not use proof_sufficiency as headline when QVAC scenario metadata is present", () => {
    const p = getDemoProofOutcomePresentation("service", {
      proof_status: "verified",
      failure_locator_summary: null,
      failed_angles: [],
      primary_failure_category: null,
      proof_sufficiency: "full",
      qvac_demo_action: "clean_proof",
      qvac_scenario_label: "Clean Local Inference",
      qvac_scenario_summary: "QVAC local inference stayed on-device and local-first.",
      qvac_expected_lineage_behavior: "new_lineage_initial_version",
    });
    expect(p.headline).toBe("Clean Local Inference");
    expect(p.headline).not.toBe("full");
  });
});
