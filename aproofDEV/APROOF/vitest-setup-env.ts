import "./src/config/load-env.js";

/**
 * Developer `.env` often sets ANCHOR_MODE=solana-devnet for local demos. Vitest loads env via `src/config/load-env`
 * in many suites; parallel e2e then hits public Solana RPC and gets rate-limited (429).
 * Default Vitest runs to sandbox/mock anchoring unless explicitly opting into devnet RPC.
 *
 * Disable the sandbox-session devnet guard so `/sandbox/session` tests succeed without live RPC
 * (same pattern as `sandbox-session-http.test.ts` local overrides).
 */
if (process.env.E2E_USE_SOLANA_DEVNET !== "true") {
  process.env.ANCHOR_MODE = "mock";
  process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
  /** `.env.local` may set `devnet`; that would force solana writer via QVAC effective mode even with mock anchor. */
  process.env.APROOF_QVAC_DEMO_MODE = "local";
}
/** Deterministic Vitest: await anchor coordinator inside sandbox ingests (live demo defaults to non-blocking). */
if (process.env.APROOF_ANCHOR_BLOCKING === undefined || process.env.APROOF_ANCHOR_BLOCKING === "") {
  process.env.APROOF_ANCHOR_BLOCKING = "1";
}
