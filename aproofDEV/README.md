# AProof × QVAC Demo Harness

**This repository contains the public QVAC demonstration harness and deterministic verification demo pipeline only.**

It is **not** the full production AProof engine, enterprise orchestration stack, or private governance infrastructure. Production engine internals, deployment systems, and proprietary coordination tooling are **intentionally out of scope** for this tree.

---

## What it does

**AProof** (in this harness) verifies whether a **QVAC local-first AI runtime** remained compliant with **deterministic runtime governance** policies for a guided demo: canonical event ingest, seven-angle evaluation, proof digests, optional chain attestation, and traceable lineage.

**In short:** AProof verifies whether **the QVAC runtime actually remained local-first** (and satisfied the other governance angles in scope) for the events recorded in this demo.

The demo proves, end to end:

- **QVAC integration** — real `@qvac/sdk` and `@qvac/llm-llamacpp` usage; local / on-device inference path for the clean scenario; **no cloud AI dependency** required for the default happy path.
- **Deterministic verification** — stable hashing and replay-oriented checks in the **public** pipeline shipped here.
- **Runtime compliance** — policy, identity, operations, model identity, retrieval, determinism, and cross-system angles (see below).
- **Lineage and provenance** — event versioning, continuity across replay, and proof traceability in the UI and API.

---

## Why QVAC

**QVAC** provides the **sovereign local AI runtime** posture. This harness uses AProof to show deterministic verification of:

- **Local execution** and runtime provenance fields  
- **Lineage continuity** (e.g. version progression on the same logical artifact)  
- **Sovereignty / local-first constraints** in the failure scenario  
- **Deterministic replay safety** where applicable in the demo baseline  

---

## QVAC capabilities used (explicit)

| Capability | Role in this repo |
|------------|-------------------|
| **`@qvac/sdk`** | QVAC integration surface used by the demo API |
| **`@qvac/llm-llamacpp`** | Local LLM inference for the clean / upgrade paths |
| **Local-first flow** | Primary demo path avoids hosted model APIs |

---

## Demo scenarios

| Scenario | Control | What it demonstrates |
|----------|---------|----------------------|
| **Clean Proof** | Run **Clean Proof** | Conformant path: local inference, governance tags held, seven-angle evaluation produces a **conformant** proof snapshot for the sandbox template. |
| **Failure Proof** | Run **Failure Proof** | Intentional **sovereignty / local-first violation** — expect non-conformant outcomes and visible failure localization (reason codes, failure intelligence in the UI). |
| **Runtime Upgrade** | Run **Runtime Upgrade** (where exposed) | Lineage-friendly change: deterministic handling of **version bump** / runtime metadata shift while preserving traceability (`event_version`, lineage fields in API payloads). |

**Why lineage matters:** proofs attach to **events** in a versioned lineage; judges can see **v1 → v2** style progression and the same subject/artifact identity across replays.

**Why deterministic verification matters:** digests and angle outcomes are reproducible from the **declared** inputs and baselines in the harness — not hand-waved UI-only states.

Angle-by-angle behavior and compared fields are documented in **`docs/QVAC-ANGLES.md`**.

---

## Seven deterministic angles

The demo evaluates these **governance angles** (names match API `product_proof.angles[].angle`):

| Angle | Summary |
|-------|---------|
| `policy_integrity` | Policy tags and contract expectations (incl. QVAC local-first / sovereignty tags). |
| `identity_access_integrity` | Caller / environment / access context vs baseline. |
| `operational_integrity` | Operational coherence (completion, health signals, ordering). |
| `model_identity_integrity` | Model / engine identity vs expected definition. |
| `retrieval_integrity` | Retrieval / tool locality vs remote dependencies where in scope. |
| `deterministic_integrity` | Canonical inputs and hash-stable fields for replay. |
| `cross_system_integrity` | Cross-system references and egress posture vs baseline. |

See **`docs/QVAC-ANGLES.md`** for narrative copy, pass/fail semantics, and failure localization guidance.

---

## Anchoring (sandbox vs Solana devnet)

This harness supports:

1. **Sandbox / simulated anchor** — `ANCHOR_MODE=mock` (or coordinator-local sandbox): batch identifiers and simulated Solana-flavored metadata for **demo only**; **not** mainnet or a production attestation network.
2. **Solana devnet** — optional **memo-style** attestation: **`tx_signature`**, **`explorer_url`**, **`anchor_batch_id`**, root hash / **`proof_digest`** fields as surfaced in API and UI.

**Important**

- **Proof validity** (conformant proof, digests, angles) is **orthogonal** to anchor success. A conformant proof may show `not_anchored` or `anchor_failed` if RPC or funding fails.
- **Devnet** requires a **funded wallet** and a reachable **`SOLANA_RPC_URL`** (public RPC may rate-limit).

Details: **`docs/QVAC-ANCHORING.md`**.

---

## Public architecture (high level)

**Browser (Vite)** → **HTTP API (Fastify)** → **deterministic verification pipeline** (event → proof units) → **optional anchor coordinator** → **Solana devnet** (when configured).

No claim of mainnet anchoring, external audit, or enterprise certification is made by this repository. See **`docs/ARCHITECTURE.md`** for a diagram and safe boundaries.

---

## Quickstart (judges / hackathon)

From the repository root (`aproofDEV/` — the folder that contains `APROOF/` and `frontend/`):

```bash
npm install
npm run qvac:harness:dev
```

In a **second** terminal, optional checks:

```bash
npm run integrity
npm run qvac:harness:verify
```

- Use the **Vite** URL (**`http://127.0.0.1:5173`**) in the browser; the app expects the **proxy** for cookies and paths (do not drive full flows against raw `:3000` in the browser).
- **Stop** listeners: `npm run stop:stack`.

**Full gate** (typecheck, tests, builds, integrity — long-running):

```bash
npm run harness:repo
```

**Per-package install** (if you skip root `npm install`): `npm install --prefix APROOF && npm install --prefix frontend`.

---

## Environment

Copy **`APROOF/.env.example`** → **`APROOF/.env.local`** (or `.env`) and **`frontend/.env.example`** as needed. **Never commit** real secrets.

Root **`.env.example`** lists cross-cutting placeholders only.

| Profile | Command | Anchoring |
|---------|---------|-----------|
| **Devnet-default backend** | `cd APROOF && npm run dev:qvac` | `solana-devnet` with public RPC defaults in script; startup readiness for devnet |
| **Sandbox-only backend** | `cd APROOF && npm run dev:qvac:local` | Mock / local sandbox coordinator |
| **Unified stack** | `npm run qvac:harness:dev` or `npm run dev:stack` | See script env (dev stack is devnet-profiled) |

---

## Documentation index

| Doc | Purpose |
|-----|---------|
| **`docs/QVAC-DEMO.md`** | Demo identity, controls, scenarios |
| **`docs/QVAC-ANGLES.md`** | Seven angles, baselines, outcomes |
| **`docs/QVAC-ANCHORING.md`** | Sandbox vs devnet, proof vs anchor |
| **`docs/QVAC-HARNESS.md`** | Tests and verification commands |
| **`docs/ARCHITECTURE.md`** | High-level architecture (public-safe) |
| **`docs/PUBLIC-RELEASE.md`** | What belongs in public vs private |
| **`PUBLIC_RELEASE_CHECKLIST.md`** | Safe publishing checklist |

---

## Public boundary (read this before forking)

- **Included:** QVAC demo harness, deterministic verification **as shipped**, optional Solana devnet smoke, UI + API for judges, integrity and QVAC-focused tests.
- **Excluded:** Full production AProof engine source, enterprise orchestration, private policy automation, proprietary scoring, internal deployment playbooks, and non-public integrations. If you need those, contact the project owners under a separate agreement.

This repository must **not** be mistaken for a **production** or **mainnet** deployment. Sandbox anchorage is labeled **sandbox**. Devnet is **testnet-class** infrastructure.

---

## License / hygiene

Do not commit **`.env`**, **keypairs**, **tokens**, or **`LOGS.local.md`** output from harness runs. Use **`.env.example`** files only as templates. For bundle hygiene, see **`npm run release:preflight`** / **`release:pack`** in `package.json`.
