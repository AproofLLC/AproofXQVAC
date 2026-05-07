import { describe, expect, it } from "vitest";
import { resolveQvacAngleSpec } from "./qvac-hardwired-baseline";

describe("resolveQvacAngleSpec", () => {
  it("uses envelope first, then metadata, then hardwired fallback", () => {
    const rowMeta = {
      metadata: {
        qvac_angle_definition: { requires: { from: "metadata" } },
      },
    } as const;
    const env = {
      baseline_id: "qvac_local_first_sandbox_baseline",
      enforcement_mode: "hardwired_demo",
      subject_external_key: "qvac_local_ai_runtime",
      environment: "sandbox",
      angles: {
        policy_integrity: { requires: { from: "envelope" } },
      },
    };
    expect(
      resolveQvacAngleSpec("policy_integrity", env, rowMeta as { metadata: Record<string, unknown> }).requires,
    ).toEqual({ from: "envelope" });
    expect(
      resolveQvacAngleSpec(
        "policy_integrity",
        { ...env, angles: {} },
        rowMeta as { metadata: Record<string, unknown> },
      ).requires,
    ).toEqual({ from: "metadata" });
    expect(resolveQvacAngleSpec("policy_integrity", undefined, { metadata: {} }).required_tags).toEqual(
      expect.arrayContaining(["qvac_local_first", "qvac_sovereignty_ok"]),
    );
  });
});
