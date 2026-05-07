/**
 * Curated demo templates — QVAC template id is defined in `qvac-sandbox-api.ts` (single source).
 */
import { QVAC_SANDBOX_TEMPLATE_ID } from "./qvac-sandbox-api";

export const DEMO_ENTRY_TEMPLATE = QVAC_SANDBOX_TEMPLATE_ID;

/** Template for the QVAC-only sandbox demo. */
export const DEMO_MULTI_SUBJECT_TEMPLATE = QVAC_SANDBOX_TEMPLATE_ID;

export const DEMO_SCENARIO_TEMPLATE = {
  /** Full QVAC sandbox demo replay. */
  resetDefault: QVAC_SANDBOX_TEMPLATE_ID,
  /** Backend-supported; not shown on the primary Demo Controls strip. */
  governedModel: "governed_model_response",
} as const;
