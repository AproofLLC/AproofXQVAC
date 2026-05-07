import { describe, expect, it } from "vitest";
import { toQvacDevnetDiagnosticFailedStep } from "./qvac-devnet-diagnostic-steps.js";

describe("toQvacDevnetDiagnosticFailedStep", () => {
  it("prefers FAILED_STEP prefix from memo/RPC formatted errors", () => {
    expect(
      toQvacDevnetDiagnosticFailedStep("MEMO_PROBE", "FAILED_STEP=rpc_rate_limited_429||RPC rate limited / 429"),
    ).toBe("rpc_rate_limited_429");
  });
});
