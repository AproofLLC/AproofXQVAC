import { describe, expect, it } from "vitest";
import { baselineUxState } from "./proof-explanations";

describe("baselineUxState", () => {
  it("treats QVAC hardwired baseline as configured (not generic missing/derived)", () => {
    expect(
      baselineUxState({
        baseline_present: true,
        baseline_status: "present",
        baseline_source: "qvac_hardwired",
        reason_code: "OK",
      }),
    ).toBe("configured");
  });
});
