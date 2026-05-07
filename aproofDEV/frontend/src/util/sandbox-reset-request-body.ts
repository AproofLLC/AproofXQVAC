import { DEMO_SCENARIO_TEMPLATE } from "../constants/demo-curated";
import { QVAC_SANDBOX_TEMPLATE_ID } from "../constants/qvac-sandbox-api";
import type { SandboxResetInput } from "../types/sandbox-reset";

/**
 * JSON body for POST /sandbox/reset — single place to avoid string drift between buttons and API.
 */
export function buildSandboxResetRequestBody(input: SandboxResetInput): Record<string, unknown> {
  if (input.mode === "full") {
    if (input.prepare_only === true && input.template === QVAC_SANDBOX_TEMPLATE_ID) {
      return { template: input.template, demo_action: "prepare_only" };
    }
    if (input.prepare_only === true) {
      return { template: input.template, prepare_only: true };
    }
    return { template: input.template };
  }
  if (input.mode === "qvac_sandbox") {
    return { template: QVAC_SANDBOX_TEMPLATE_ID, demo_action: input.demo_action };
  }
  if (input.mode === "targeted") {
    const demo_rail = String(input.demo_rail ?? "").trim();
    return {
      template: "demo_all_rails",
      demo_rail,
      demo_action: input.demo_action,
    };
  }
  const _exhaustive: never = input;
  return _exhaustive;
}

/** Used by tests / demo orchestration to assert reset-default template id. */
export function qvacResetDemoTemplate(): string {
  return DEMO_SCENARIO_TEMPLATE.resetDefault;
}
