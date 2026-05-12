# Public release positioning (AProof × QVAC Demo Harness)

This file states what **belongs** in the public demo repository vs what must stay **private**.

> **This repository is a public demonstration harness and does not contain the full production AProof engine.**

## What this public repo is

- A **runnable** integration and verification **harness** for **QVAC** (local-first AI runtime) with AProof-style **deterministic proofs** in code shipped here.  
- A **judge-friendly** codebase: UI, API, tests, integrity checks, optional **Solana devnet** anchoring.  
- Documentation of **runtime governance semantics** as exposed through the **public** angle model and API fields.

## What this public repo is not

- The **full production AProof engine** or its private modules.  
- **Enterprise** orchestration, internal enforcement planes, or customer-specific integrations.  
- **Mainnet** financial infrastructure — devnet is **testnet-class**; sandbox anchoring is explicitly **simulated** or demo-scoped.  
- A claim of **external audit**, **formal certification**, or **regulatory approval**.

## Secrets and operational hygiene

- Ship **`.env.example`** only; real **`SOLANA_WALLET_SECRET`**, provider API keys, and DB passwords must never be committed.  
- Wallet JSON under **`.local/`** is **gitignored** by design.  
- Harness output goes to **`LOGS.local.md`** (gitignored). **`LOGS.md`** in the repo is a short, non-sensitive template.

## Tests that defend the public story

- **`npm run integrity`** — template parity, rail consistency.  
- **`npm run qvac:harness:verify`** — QVAC-focused Vitest suites and builds.  
- **`npm run harness:repo`** — broader gate including full backend/frontend verification (longer).

## Publishing

Follow **`PUBLIC_RELEASE_CHECKLIST.md`** for a safe release process (fresh repo, secret scan, scrub history).
