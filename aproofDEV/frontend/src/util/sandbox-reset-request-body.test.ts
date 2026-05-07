import { describe, expect, it } from "vitest";
import {
  QVAC_DEMO_ACTION_CLEAN,
  QVAC_DEMO_ACTION_FAILURE,
  QVAC_DEMO_ACTION_RESET,
  QVAC_DEMO_ACTION_RUNTIME_UPGRADE,
  QVAC_SANDBOX_TEMPLATE_ID,
} from "../constants/qvac-sandbox-api";
import type { SandboxResetInput } from "../types/sandbox-reset";
import { buildSandboxResetRequestBody } from "./sandbox-reset-request-body";

describe("buildSandboxResetRequestBody", () => {
  it("Run Clean Proof → qvac_sandbox_demo + clean_proof only (no demo_rail)", () => {
    const input: SandboxResetInput = { mode: "qvac_sandbox", demo_action: "clean_proof" };
    const body = buildSandboxResetRequestBody(input);
    expect(body).toEqual({
      template: QVAC_SANDBOX_TEMPLATE_ID,
      demo_action: QVAC_DEMO_ACTION_CLEAN,
    });
    expect(body).not.toHaveProperty("demo_rail");
    expect(body).not.toHaveProperty("version_update");
  });

  it("Run Failure Proof → qvac_sandbox_demo + failure_proof only (no demo_all_rails)", () => {
    const input: SandboxResetInput = { mode: "qvac_sandbox", demo_action: "failure_proof" };
    const body = buildSandboxResetRequestBody(input);
    expect(body).toEqual({
      template: QVAC_SANDBOX_TEMPLATE_ID,
      demo_action: QVAC_DEMO_ACTION_FAILURE,
    });
    expect(body).not.toHaveProperty("demo_rail");
    expect(body.template).not.toBe("demo_all_rails");
  });

  it("Reset Demo → template + prepare_only (QVAC path)", () => {
    const input: SandboxResetInput = { mode: "qvac_sandbox", demo_action: "prepare_only" };
    expect(buildSandboxResetRequestBody(input)).toEqual({
      template: QVAC_SANDBOX_TEMPLATE_ID,
      demo_action: QVAC_DEMO_ACTION_RESET,
    });
  });

  it("Runtime Upgrade → qvac_sandbox_demo + runtime_upgrade only", () => {
    const input: SandboxResetInput = { mode: "qvac_sandbox", demo_action: "runtime_upgrade" };
    expect(buildSandboxResetRequestBody(input)).toEqual({
      template: QVAC_SANDBOX_TEMPLATE_ID,
      demo_action: QVAC_DEMO_ACTION_RUNTIME_UPGRADE,
    });
  });

  it("QVAC full prepare_only legacy input still maps to demo_action prepare_only", () => {
    const input: SandboxResetInput = {
      mode: "full",
      template: QVAC_SANDBOX_TEMPLATE_ID,
      prepare_only: true,
    };
    expect(buildSandboxResetRequestBody(input)).toEqual({
      template: QVAC_SANDBOX_TEMPLATE_ID,
      demo_action: QVAC_DEMO_ACTION_RESET,
    });
  });

  it("multi-rail targeted still uses demo_all_rails + demo_rail", () => {
    const input: SandboxResetInput = {
      mode: "targeted",
      demo_rail: "model",
      demo_action: "clean_proof",
    };
    expect(buildSandboxResetRequestBody(input)).toEqual({
      template: "demo_all_rails",
      demo_rail: "model",
      demo_action: "clean_proof",
    });
  });
});
