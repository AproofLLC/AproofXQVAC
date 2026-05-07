/**
 * QVAC sandbox HTTP API contract — must match APROOF POST /sandbox/reset normalization
 * (`failure_proof` → internal `failure`, `prepare_only` → workspace reset).
 */
export const QVAC_SANDBOX_TEMPLATE_ID = "qvac_sandbox_demo" as const;

export const QVAC_DEMO_ACTION_CLEAN = "clean_proof" as const;
/** Wire JSON uses `failure_proof`; backend normalizes to `failure` for ingest. */
export const QVAC_DEMO_ACTION_FAILURE = "failure_proof" as const;
/** QVAC-only workspace reset: clears proofs/events/failures and re-prepares subject (no ingest). */
export const QVAC_DEMO_ACTION_RESET = "prepare_only" as const;

/** Adds a lineage version event (requires an existing proof event — run Clean Proof first). */
export const QVAC_DEMO_ACTION_RUNTIME_UPGRADE = "runtime_upgrade" as const;

export type QvacWireDemoAction =
  | typeof QVAC_DEMO_ACTION_CLEAN
  | typeof QVAC_DEMO_ACTION_FAILURE
  | typeof QVAC_DEMO_ACTION_RESET
  | typeof QVAC_DEMO_ACTION_RUNTIME_UPGRADE;
