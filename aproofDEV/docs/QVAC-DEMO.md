# QVAC demo — how it works

This repository is positioned as the **AProof × QVAC deterministic verification demo**. The product surface is the **QVAC Local AI Runtime** sandbox: one guided workspace, three controls, and the full seven-angle proof engine.

## Identity

- **Template:** `qvac_sandbox_demo`  
- **Sandbox subject `external_key`:** `qvac_local_ai_runtime`  
- **`GET /qvac/status`:** read-only integration metadata (does not mutate proofs or hashes)  
- **Hardwired baseline (demo context):** `qvac_local_first_sandbox_baseline` — documents local-first expectations across all seven angles; evaluation still goes through normal baselines and `processEvent`  

## Three UI actions

1. **Run Clean Proof** — `POST /sandbox/reset` with `{ template: "qvac_sandbox_demo", demo_action: "clean_proof" }`  
2. **Run Failure Proof** — same with `demo_action: "failure_proof"` (sovereignty violation path)  
3. **Reset Demo** — `demo_action: "prepare_only"` clears demo state for replay  

Session bootstrap uses `POST /sandbox/session` with the QVAC template; the UI ensures this via `ensureQvacSandboxSession`.

## Determinism and sovereignty

- **Canonicalization and proof digests** follow production rules — no demo bypass.  
- **Policy tags** (e.g. `qvac_local_first`, `qvac_sovereignty_ok`) come from QVAC ingest fields; violations surface as real engine outcomes and failure locator copy.  

## What this repo is not

User-facing docs and copy emphasize **QVAC only**. Internal APIs may still accept other sandbox template ids for **tests and compatibility**; integrity checks keep frontend and backend template lists aligned. That does not change the **product story**: reviewers should use the QVAC flows above.

## Local run

See root **`README.md`** — `npm run qvac:harness:dev` (unified) or separate `npm run dev:qvac` in `APROOF/` and `frontend/`.

## Related

- **`QVAC-HARNESS.md`** — automated verification  
- **`QVAC-ANCHORING.md`** — optional Solana Devnet memos vs proof validity  
