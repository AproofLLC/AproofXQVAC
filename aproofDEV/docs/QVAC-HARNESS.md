# QVAC harness

Scripts enforce **typecheck**, **QVAC-focused tests**, **builds**, and **cross-package integrity** without weakening proof logic.

## Commands (repository root)

| Script | Purpose |
|--------|---------|
| `npm run qvac:harness:verify` | Full QVAC gate: package script checks, APROOF + frontend typecheck, `test:qvac:harness` in both packages, builds, append to **`LOGS.local.md`** (gitignored), informational `anchor:devnet:diagnose` |
| `npm run verify:qvac:harness` | Same as `qvac:harness:verify` (alias via `qvac-final-harness-check.mjs`) |
| `npm run harness:repo` | `stop:stack` → `npm run verify` (backend `verify:all`, frontend test/build, `integrity`) → `qvac:harness:verify` |
| `npm run integrity` | Rail SSOT, sandbox template list parity (frontend ↔ APROOF src ↔ optional `dist`), demo-curated ⊆ backend |
| `npm run qvac:harness:dev` | Unified **QVAC** dev stack: backend `dev:qvac`, wait for `/health`, frontend `dev:qvac`, proxy checks (`scripts/qvac-dev-stack.mjs`) |
| `npm run stop:stack` | Free common dev ports (API, Vite, preview) |

## Backend QVAC tests

`APROOF/package.json` — `test:qvac:harness` runs:

- `src/http/qvac-live-harness.test.ts` — session, harness status, clean/failure/reset cycle  
- `src/http/qvac-demo-mode-http.test.ts` — includes `GET /qvac/demo/diagnose`  
- `src/http/qvac-sandbox-demo.test.ts` — template, single subject, baselines, scenarios  

## Frontend QVAC tests

`frontend/package.json` — `test:qvac:harness` runs control wiring, seven-angle UI, `apiFetch` credentials, proxy target guards, and sandbox reset body builders.

## Proof validity vs anchor status

Harnesses assert **proof verification** can be `valid` or `not_anchored` while the engine outcome is conformant. **Devnet diagnose** may show RPC/funding issues; that must **not** fail the QVAC harness as long as proof generation and tests pass. Wording:

**“Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted.”**

## Cursor / agent rule

`.cursor/rules/unified-dev-stack.mdc` — prefer unified stack commands; do not recommend browser-on-API-port workflows for demo verification.
