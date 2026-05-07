import { describe, expect, it } from "vitest";
import { qvacUiForceLocalSandboxPresentation } from "./qvac-anchor-ui";

describe("qvacUiForceLocalSandboxPresentation", () => {
  it("forces local when effective_qvac_anchor_mode is local_sandbox", () => {
    expect(
      qvacUiForceLocalSandboxPresentation(
        { effective_qvac_anchor_mode: "local_sandbox", demo_mode: "local" },
        false,
      ),
    ).toBe(true);
  });

  it("never forces local when effective_qvac_anchor_mode is solana_devnet", () => {
    expect(
      qvacUiForceLocalSandboxPresentation(
        { effective_qvac_anchor_mode: "solana_devnet", demo_mode: "local" },
        false,
      ),
    ).toBe(false);
  });

  it("falls back to demo_mode heuristic when effective mode is absent", () => {
    expect(qvacUiForceLocalSandboxPresentation({ demo_mode: "local", anchor_display: "local_sandbox" }, false)).toBe(
      true,
    );
  });

  it("treats loading as local presentation", () => {
    expect(qvacUiForceLocalSandboxPresentation({ effective_qvac_anchor_mode: "solana_devnet" }, true)).toBe(true);
  });
});
