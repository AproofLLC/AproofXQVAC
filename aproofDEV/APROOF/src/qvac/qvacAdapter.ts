import * as qvacSdk from "@qvac/sdk";

import { resolveAnchorMode } from "../anchor/solana-devnet-anchor.js";
import { QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY } from "./qvac-sandbox-constants.js";
import { resolveEffectiveQvacAnchorMode, resolveQvacDemoMode } from "./qvac-demo-mode-env.js";

export function getQvacIntegrationStatus() {
  try {
    void qvacSdk;
  } catch {
    /* SDK load failure should not take down the API; status still reflects dependency wiring. */
  }
  const demo_mode = resolveQvacDemoMode();
  const anchor_mode_env = resolveAnchorMode();
  /** Includes `ANCHOR_MODE=solana-devnet` and `APROOF_QVAC_DEMO_MODE=devnet`. */
  const effective_qvac_anchor_mode = resolveEffectiveQvacAnchorMode();
  const qvac_anchor_network =
    effective_qvac_anchor_mode === "local_sandbox" ? "solana-sandbox" : "solana-devnet";
  const qvac_anchor_ui_mode =
    effective_qvac_anchor_mode === "local_sandbox" ? "sandbox" : "solana-devnet";
  return {
    installed: true,
    provider: "qvac",
    mode: "local-first",
    capabilities: ["llm_inference"],
    sandbox_subject_id: QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY,
    demo_mode,
    anchor_mode_env,
    effective_qvac_anchor_mode,
    /** UI hint derived from `effective_qvac_anchor_mode` (single source of truth). */
    anchor_display: effective_qvac_anchor_mode === "solana_devnet" ? "solana_devnet" : "local_sandbox",
    qvac_anchor_network,
    qvac_anchor_ui_mode,
  };
}
