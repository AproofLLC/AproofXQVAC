/** Targeted replay / internal API (POST /sandbox/reset with template `demo_all_rails` + `demo_rail`). Not part of the QVAC UI story. */
export type DemoSandboxAction = "clean_proof" | "failure" | "version_update";

/** Wire-only actions for POST /sandbox/reset with template qvac_sandbox_demo (no demo_rail). */
export type QvacSandboxDemoWireAction = "clean_proof" | "failure_proof" | "prepare_only" | "runtime_upgrade";

export type SandboxResetInput =
  | { mode: "full"; template: string; prepare_only?: boolean }
  | { mode: "qvac_sandbox"; demo_action: QvacSandboxDemoWireAction }
  | { mode: "targeted"; demo_rail: string; demo_action: DemoSandboxAction };
