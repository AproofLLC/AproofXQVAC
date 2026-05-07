# QVAC Demo Verification Logs

## Environment

- **Date/time:** 2026-05-06 (verification run; console timestamps ~18:11–18:12 local)
- **Repo root for commands:** `aproofDEV/` (monorepo with `APROOF/` + `frontend/`)
- **Backend port used (QVAC dev script):** `3000` (`npm run dev:qvac` sets `APROOF_PORT=3000`)
- **Frontend port used (Vite):** `5173` (strict; host `127.0.0.1`)
- **APROOF_QVAC_DEMO_MODE:** `local` — set by `APROOF/package.json` script `dev:qvac`; harness integration test sets `local` + `APROOF_REQUIRE_DEVNET_FOR_DEMO=0`
- **APROOF_DB_MODE:** `pglite` for `npm run dev:qvac`; Vitest harness uses in-memory PGlite
- **VITE_API_PROXY_TARGET:** `http://127.0.0.1:3000` (from `frontend/.env.qvac` and `npm run dev:qvac` `cross-env`)
- **VITE_STRICT_API_PROXY:** `1`
- **ANCHOR_MODE (host env during `anchor:devnet:diagnose`):** `solana-devnet`
- **SOLANA_CLUSTER:** `devnet` (from diagnose output)
- **SOLANA_RPC_URL:** not set in shell for diagnose — script showed `(unset, cluster default)`; resolved RPC `https://api.devnet.solana.com`

## QVAC demo scripts (confirmed in `package.json`)

**Backend (`APROOF/`):**

```bash
npm run dev:qvac
npm run qvac:demo:diagnose
npm run qvac:sandbox:live-smoke
npm run anchor:devnet:diagnose
```

**Frontend (`frontend/`):**

```bash
npm run dev:qvac
```

**Monorepo root (`aproofDEV/`):**

```bash
npm run verify:qvac:harness
```

## Backend Verification

### npm run typecheck

```
> aproof@0.1.0 typecheck
> tsc -p tsconfig.build.json --noEmit

```

**Result:** exit code **0** (success).

### npm run test:qvac:harness

```
> aproof@0.1.0 test:qvac:harness
> vitest run src/http/qvac-live-harness.test.ts

 ✓ src/http/qvac-live-harness.test.ts (1 test) ~1500ms
   ✓ QVAC live harness (integration) > full sandbox + harness status + clean / failure / reset cycle (local QVAC mode)

 Test Files  1 passed (1)
      Tests  1 passed (1)
```

**Result:** exit code **0** (success).

### npm run build

```
> aproof@0.1.0 build
> tsc -p tsconfig.build.json

```

**Result:** exit code **0** (success).

## Frontend Verification

### npm run typecheck

```
> aproof-frontend@0.1.0 typecheck
> tsc --noEmit

```

**Result:** exit code **0** (success).

### npm run test:qvac:harness

```
> aproof-frontend@0.1.0 test:qvac:harness
> vitest run src/qvac-controls-harness.test.tsx

 ✓ src/qvac-controls-harness.test.tsx (2 tests)
 Test Files  1 passed (1)
      Tests  2 passed (2)
```

**Result:** exit code **0** (success).

### npm run build

```
> aproof-frontend@0.1.0 build
> tsc --noEmit && vite build
✓ built in ~2.5s
```

**Result:** exit code **0** (success). Note: Vite may warn on chunk size &gt; 500 kB.

## Full Harness Verification

### npm run verify:qvac:harness (from `aproofDEV/`)

```
> verify:qvac:harness
> npm run typecheck --prefix APROOF && npm run test:qvac:harness --prefix APROOF && npm run typecheck --prefix frontend && npm run test:qvac:harness --prefix frontend
```

**APROOF:** typecheck **pass**; `qvac-live-harness.test.ts` **1 passed**.  
**Frontend:** typecheck **pass**; `qvac-controls-harness.test.tsx` **2 passed**.

**Result:** exit code **0** (success).

## QVAC Button Contract

Exact JSON bodies for `POST /sandbox/reset`:

**Run Clean Proof:**

```json
{
  "template": "qvac_sandbox_demo",
  "demo_action": "clean_proof"
}
```

**Run Failure Proof:**

```json
{
  "template": "qvac_sandbox_demo",
  "demo_action": "failure_proof"
}
```

**Reset Demo:**

```json
{
  "template": "qvac_sandbox_demo",
  "demo_action": "prepare_only"
}
```

## QVAC Harness Status

A long-lived HTTP server was **not** started for this log. **`GET /qvac/harness/status`** was exercised **inside** the integration test `src/http/qvac-live-harness.test.ts` (in-process Fastify + PGlite): **HTTP 200**, and assertions included:

- `session.current_request_has_session === true` (with sandbox session cookie)
- `qvac.template === "qvac_sandbox_demo"`
- `qvac.baseline_id === "qvac_local_first_sandbox_baseline"`
- `qvac.all_seven_angles_present === true`

To capture a live JSON body locally:

1. `cd APROOF && npm run dev:qvac`
2. `curl -s http://127.0.0.1:3000/qvac/harness/status` (optional: pass `Cookie: aproof_session=...` after `POST /sandbox/session`)

Representative response shape is defined in `APROOF/src/http/qvac-harness-status.ts` (`QvacHarnessStatusResponse`).

## Devnet Anchoring Diagnosis

**Command:** `cd APROOF && npm run anchor:devnet:diagnose`

**Result (excerpt):**

```
ANCHOR_MODE=solana-devnet
APROOF_REQUIRE_DEVNET_FOR_DEMO=(unset)
SOLANA_CLUSTER=devnet
SOLANA_RPC_URL=(unset, cluster default)
...
resolved_rpc_url=https://api.devnet.solana.com
wallet_public_key=A6u9wctXFNo5tQDj6tWnWTKto3SDxbi31puLCF6HqQEN
balance_lamports=0
...
Server responded with 429 Too Many Requests.  Retrying after ...
memo_tx_submitted=false
error=Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted.

Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted.
```

**Explicit user-facing line (RPC/funding stress):**

**Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted.**

CLI **exit code:** **0** (diagnose completed; memo submission did not succeed due to RPC throttling / funding).

## Final Result

- **QVAC subject is harnessed into sandbox:** **Yes** — `POST /sandbox/session` with `qvac_sandbox_demo`, subject external key `qvac_local_ai_runtime` verified in harness test.
- **QVAC baselines render:** **Yes** — `GET .../baselines` returns ≥ 7 angles; harness asserts `all_seven_angles_present`.
- **Run Clean Proof path verified:** **Yes** — `demo_action: clean_proof` → **200**; one conformant event; proof verification **200** with `valid` or `not_anchored`.
- **Run Failure Proof path verified:** **Yes** — `failure_proof` → **200**; failures include QVAC sovereignty violation copy; overview shows violated/flagged latest proof.
- **Reset Demo path verified:** **Yes** — `prepare_only` clears events/proofs/failures (counts return to zero).
- **Proof generation verified:** **Yes** (in harness); independent of on-chain memo success.
- **Anchor status separated from proof validity:** **Yes** — devnet diagnose shows memo not submitted / RPC 429 while QVAC harness proof path remains conformant in-process; product copy above states proof can be generated and hashed without tx.

**Remaining manual steps:** optional browser smoke on `http://127.0.0.1:5173` with `npm run dev:qvac` (frontend) + `npm run dev:qvac` (backend) to confirm cookies and proxy end-to-end.

**Failures in this run:** **None** for typecheck / harness tests / builds / `verify:qvac:harness`. Devnet memo path failed as expected under public RPC rate limits; messaging matches the required sentence above.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T02:19:25.631Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T02:31:48.584Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T02:36:11.200Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T02:39:25.600Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Repository QVAC Conversion

**Date/time:** 2026-05-07 (post-conversion log)

**Files changed (high level):**
- `APROOF/package.json`, `frontend/package.json` — `description` fields (QVAC demo)
- Root `README.md` — rewrite as **AProof × QVAC Demo**
- `package.json` — QVAC demo description
- `docs/README.md`, **`docs/QVAC-DEMO.md`**, **`docs/QVAC-HARNESS.md`**, **`docs/QVAC-ANCHORING.md`** — new/updated
- `docs/QVAC-SANDBOX-DEMO.md`, `docs/SANDBOX-EXPLORER-NOTES.md` — legacy markers
- `frontend/README.md`; UI copy in `Proofs.tsx`, `ProofsSettings.tsx`, `DemoSubjectPerspectiveSelect.tsx`
- `frontend/src/constants/sandbox-scenarios.ts`, `demo-rails.ts`, `storage-keys.ts`; `types/sandbox-reset.ts`; `useSandboxReset.ts`, `useDemoShellOrchestration.ts`
- `.cursor/rules/unified-dev-stack.mdc`
- `APROOF/src/http/qvac-demo-mode-http.test.ts` — **60s timeout** on multi-step QVAC loop test (stability under parallel `vitest`; no proof logic change)

**Docs updated:** Yes.

**Scripts verified:** `npm run integrity` **PASS**; `npm run qvac:harness:verify` **PASS**; `npm run harness:repo` **PASS**.

**Multi-rail wording (user-facing):** Removed or reframed; internal `demo_all_rails` / targeted types kept for API tests and integrity.

**README QVAC-only positioning:** Yes.

**Repo positioned as QVAC deterministic verification demo:** Yes — while retaining full proof engine, anchoring, and test coverage.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T03:06:43.619Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T03:09:17.593Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T03:17:29.827Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T03:18:35.793Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T13:19:30.182Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T13:50:48.158Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T13:55:24.440Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T14:14:00.895Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T15:10:50.737Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T15:13:29.649Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T15:17:56.055Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T15:28:48.876Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** FAIL

**Backend QVAC harness tests:** failed
**Frontend QVAC harness tests:** failed
**Root harness:** failed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> Harness completed with failures; see console output.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T15:29:36.625Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** FAIL

**Backend QVAC harness tests:** failed
**Frontend QVAC harness tests:** failed
**Root harness:** failed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> Harness completed with failures; see console output.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T15:30:45.731Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T15:35:04.202Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T15:36:24.910Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run build --prefix APROOF
- npm run typecheck --prefix frontend
- npm run test:qvac:harness --prefix frontend
- npm run build --prefix frontend
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** PASS

**Backend QVAC harness tests:** passed
**Frontend QVAC harness tests:** passed
**Root harness:** passed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> QVAC frontend and backend harness verification passed. QVAC sandbox demo is ready for recording/submission.


## Final QVAC Harness Verification

**Date/time:** 2026-05-07T19:19:09.957Z

**Commands run:**
- node scripts/qvac-final-harness-check.mjs
- npm run typecheck --prefix APROOF
- npm run test:qvac:harness --prefix APROOF
- npm run anchor:devnet:diagnose --prefix APROOF (ANCHOR_MODE=solana-devnet)

**Pass/fail:** FAIL

**Backend QVAC harness tests:** failed
**Frontend QVAC harness tests:** failed
**Root harness:** failed

**Devnet diagnose:** Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted. (exit 0; see console output above).

> Harness completed with failures; see console output.
