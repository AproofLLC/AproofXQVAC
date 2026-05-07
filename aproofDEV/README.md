# AProof × QVAC Demo

**AProof × QVAC Deterministic Verification Demo** — this repository is a **QVAC-focused** workspace. AProof verifies whether a **QVAC local-first AI runtime** actually remained **local**, **sovereign**, and **policy compliant**, then produces **deterministic proofs** through the same seven-angle engine used in production (hashing, canonicalization, and anchoring infrastructure are unchanged).

This demo shows:

- **Deterministic proof generation** — stable digests and evaluation through the normal pipeline  
- **Seven-angle integrity evaluation** — policy through cross-system integrity  
- **Local-first runtime verification** — on-device, local execution posture  
- **Sovereignty violation detection** — intentional failure path with explicit engine copy  
- **Optional Solana proof anchoring** — chain attestation separate from proof validity  

---

## What QVAC is

QVAC is a **local-first AI runtime** posture:

- Inference runs **on-device** (or in a local sandbox runtime), not routed through a hosted model API as the primary path  
- **No cloud dependency** is required for the demo’s clean path  
- **No external AI gateway** is assumed for local-first verification  

The UI and docs here describe that model in product language; the backend uses real **`@qvac/sdk`** / **`@qvac/llm-llamacpp`** dependencies.

---

## What AProof does

- **Evaluates runtime behavior** against baselines and policy tags derived from ingest (including QVAC scalars)  
- **Verifies sovereignty / integrity** across seven angles where applicable  
- **Produces deterministic proofs** — canonicalization and hashing are not demo shortcuts  
- **Separates proof validity from anchor status** — a conformant proof can show `not_anchored` or anchor errors when Devnet RPC/funding fails  

---

## Demo scenarios

1. **Clean local-first inference** — **Run Clean Proof** (`qvac_sandbox_demo` + `clean_proof`): expect a **conformant** outcome through the normal pipeline.  
2. **Sovereignty violation** — **Run Failure Proof** (`failure_proof`): expect violated/flagged proof and failure detail (e.g. sovereignty violation copy from the engine).  
3. **Reset / replay-safe state** — **Reset Demo** (`prepare_only`): clears demo event/proof/failure counts for the sandbox workspace so you can re-run scenarios cleanly.  

---

## Seven-angle model

Briefly, the **seven integrity angles** evaluated by the engine include:

| Angle | Role (summary) |
|--------|----------------|
| `policy_integrity` | Policy tags and required rules (e.g. local-first / sovereignty tags for QVAC) |
| `identity_access_integrity` | Who/what accessed runtime and credentials scope |
| `operational_integrity` | Runtime availability, completion, error posture |
| `model_identity_integrity` | Model/runtime identity and execution target |
| `retrieval_integrity` | Retrieval locality vs remote/vector dependencies |
| `deterministic_integrity` | Stable canonical event and hash inputs |
| `cross_system_integrity` | External/cloud dependencies and egress |

The QVAC sandbox uses a **hardwired seven-angle sandbox baseline** for demo clarity (`qvac_local_first_sandbox_baseline`); outcomes still flow through the **normal proof pipeline** — there is no parallel “demo-only” pass/fail engine.

---

## Local demo startup

Use the **Vite proxy** in the browser (`http://127.0.0.1:5173`); do not use the raw API origin for app flows (cookies and paths expect the proxy).

**Backend** (from `APROOF/`):

```bash
cd APROOF
npm install
npm run dev:qvac
```

`dev:qvac` sets stable demo defaults (e.g. PGlite, local QVAC demo mode, port **3000**). See **Environment** below.

**Frontend** (from `frontend/`):

```bash
cd frontend
npm install
npm run dev:qvac
```

**Unified stack** (repository root — the directory that contains `APROOF/` and `frontend/`):

```bash
npm install
npm run qvac:harness:dev
```

Waits for backend `/health`, then starts the frontend with the correct proxy target (same checks as the generic `dev:stack` pattern, but for QVAC `dev:qvac`).

**Verification** (full repo gate — stops dev ports, runs backend `verify:all`, frontend tests/build, integrity, then QVAC harness):

```bash
npm run harness:repo
```

**QVAC harness only** (typecheck, QVAC tests, builds, diagnose logging):

```bash
npm run qvac:harness:verify
```

**Integrity / template parity** (no network):

```bash
npm run integrity
```

**Stop local listeners:**

```bash
npm run stop:stack
```

---

## Environment (QVAC demo)

**Backend** — two supported profiles:

### A — Local QVAC demo (default)

| Variable | Expected |
|----------|----------|
| `APROOF_PORT` | `3000` (or your choice) |
| `APROOF_DB_MODE` | `pglite` |
| `APROOF_QVAC_DEMO_MODE` | `local` (or unset → local) |

Fast proofs and **sandbox / local demo** anchor batches only. No Solana RPC is called for anchoring, even if `ANCHOR_MODE=solana-devnet` is set in `.env`.

`npm run dev:qvac` sets **`APROOF_QVAC_DEMO_MODE=local`** and related defaults (see `APROOF/package.json`).

### B — Real Solana devnet QVAC demo

| Variable | Expected |
|----------|----------|
| `APROOF_QVAC_DEMO_MODE` | **`devnet`** |
| `ANCHOR_MODE` | **`solana-devnet`** |
| `SOLANA_CLUSTER` | **`devnet`** |
| `SOLANA_RPC_URL` | Reliable devnet RPC URL |
| `SOLANA_KEYPAIR_PATH` | Signer keypair JSON (or enable autocreate — see `APROOF/.env.example`) |
| `SOLANA_AUTO_AIRDROP_DEVNET` | `true` optional — attempts airdrop when balance is low |

On startup, the API runs **devnet readiness** checks (wallet, balance, optional airdrop). If the wallet cannot be funded, the process exits with an explicit error — it does not claim anchoring works.

**Preflight:** from repo root or `APROOF/`:

```bash
npm run qvac:devnet:ready
```

Prints wallet, balance, env validation, and **`READY_FOR_DEVNET_ANCHOR=true|false`**. Add `QVAC_DEVNET_READY_SUBMIT_MEMO=1` to optionally send one memo smoke transaction.

**Frontend** — `npm run dev:qvac` / `.env.qvac`:

| Variable | Expected |
|----------|----------|
| `VITE_API_PROXY_TARGET` | `http://127.0.0.1:3000` |
| `VITE_STRICT_API_PROXY` | `1` |

---

## Devnet anchoring

- **Proof generation** (digests, seven-angle outcomes) **works independently** from whether a Devnet memo transaction lands.  
- **Public Solana Devnet RPC** may **429** or throttle; airdrops can fail — that affects **anchoring**, not whether the proof was computed correctly in the app.  
- **Anchor failure does not invalidate proofs** — you may see `not_anchored`, `anchor_failed`, or similar on the snapshot while proof status remains **conformant** for a clean run.  

Exact product wording when funding/RPC blocks submission:

**“Solana devnet funding/RPC unavailable. Proof generated and hashed; transaction not submitted.”**

**QVAC devnet preflight:** `npm run qvac:devnet:ready`. Broader context: **`docs/QVAC-ANCHORING.md`**, **`docs/QVAC-DEMO.md`**, **`docs/QVAC-HARNESS.md`**.

---

## Repository layout

| Path | Role |
|------|------|
| `APROOF/` | Fastify API, proof pipeline, PGlite/Postgres, Vitest, QVAC integration |
| `frontend/` | Vite + React QVAC demo UI |
| `docs/` | QVAC demo, harness, anchoring docs |
| `scripts/` | Stack orchestration, integrity, QVAC harness |

---

## Documentation

- **`docs/QVAC-DEMO.md`** — how the QVAC sandbox demo works end-to-end  
- **`docs/QVAC-HARNESS.md`** — harness scripts and verification commands  
- **`docs/QVAC-ANCHORING.md`** — Devnet anchoring vs proof validity  

Legacy / supplementary: **`docs/QVAC-SANDBOX-DEMO.md`**, **`docs/SANDBOX-EXPLORER-NOTES.md`** (marked legacy where generic sandbox wording remains).

---

## License / security

Do not commit **`.env`**, keypairs, or secrets. Use **`APROOF/.env.example`** as a template. For reviewer bundles, use **`npm run release:pack`** from the repository root (see script output for hygiene rules).
