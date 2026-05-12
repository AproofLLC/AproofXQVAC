# QVAC demo — how it works

This repository ships the **AProof × QVAC Demo Harness**: a **public** integration surface for **QVAC** (sovereign local-first AI runtime) with deterministic verification, lineage, and optional Solana devnet attestation. It does **not** include proprietary production AProof internals.

## Identity

- **Template:** `qvac_sandbox_demo`  
- **Sandbox subject `external_key`:** `qvac_local_ai_runtime`  
- **`GET /qvac/status`:** read-only integration metadata (does not mutate proofs or hashes)  
- **Demo baseline:** `qvac_local_first_sandbox_baseline` — encodes local-first / sovereignty expectations across angles; evaluation runs through the **same public harness pipeline** wired in this repo (not a hidden parallel engine).

## Scenario controls

1. **Clean Proof** — `demo_action: "clean_proof"`  
   - **Shows:** conformant path; local **`@qvac/llm-llamacpp`** inference; governance tags held.  
2. **Failure Proof** — `demo_action: "failure_proof"`  
   - **Shows:** intentional **sovereignty / local-first** violation; non-conformant angle(s); failure localization.  
3. **Runtime Upgrade** — `demo_action: "runtime_upgrade"` (when enabled in UI)  
   - **Shows:** lineage-aware **version progression** (e.g. `event_version` bump) with continuity of the same logical artifact/subject — deterministic identity across replay.  
4. **Reset Demo** — `demo_action: "prepare_only"`  
   - **Clears** sandbox demo state for a clean replay.

Session bootstrap uses `POST /sandbox/session` with the QVAC template.

## Determinism, lineage, provenance

- **Digests** and proof artifacts are produced by the harness pipeline shipped here — suitable for judge review and tests.  
- **Lineage:** events carry lineage and version fields so reviewers can follow **v1 → v2** narratives and trace proofs to event identity.  
- **Anchoring** is **optional** and **orthogonal** to proof conformance — see **`QVAC-ANCHORING.md`**.

## QVAC capabilities (explicit)

- **`@qvac/sdk`** — integration library used by the API.  
- **`@qvac/llm-llamacpp`** — local LLM inference for clean / upgrade paths.  
- **No cloud AI dependency** is required for the default clean-path demo.

## Local run

Root **`README.md`** — `npm install` then `npm run qvac:harness:dev`, or `npm run dev:stack` for the devnet-profiled interactive stack.

## Related docs

| Doc | Contents |
|-----|----------|
| **`QVAC-ANGLES.md`** | Seven angles, pass/fail, localization |
| **`QVAC-ANCHORING.md`** | Sandbox vs devnet; proof vs anchor validity |
| **`QVAC-HARNESS.md`** | Verification commands |
| **`ARCHITECTURE.md`** | High-level diagram |
| **`PUBLIC-RELEASE.md`** | Public vs private boundary |

Legacy deep links: **`QVAC-SANDBOX-DEMO.md`**, **`SANDBOX-EXPLORER-NOTES.md`** (non-QVAC-generic wording; prefer this file for the public story).
