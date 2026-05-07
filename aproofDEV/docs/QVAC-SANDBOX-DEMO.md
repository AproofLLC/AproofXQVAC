# QVAC Sandbox Demo

> **Note (2026):** For the canonical, repo-first narrative, see **`QVAC-DEMO.md`**, **`QVAC-HARNESS.md`**, and **`QVAC-ANCHORING.md`**. This file remains as a detailed technical appendix.

The **QVAC sandbox demo** is the only sandbox demo subject surfaced in the product UI. AProof still uses the same proof pipeline everywhere: **hashing, canonicalization, anchoring, and seven-angle evaluation are unchanged** for production and testnet.

## Sandbox subject

- `external_key` (demo subject identity): `qvac_local_ai_runtime`
- `subject_type`: `service`
- `environment`: `sandbox` (testnet session)
- `display_name`: `QVAC Local AI Runtime`

Older non-QVAC template entry paths are not shown from this guided UI; generic and production subjects remain available outside the QVAC demo when applicable.

## Hardwired seven-angle sandbox baseline (demo context only)

For **demo clarity**, the backend attaches a hardwired **QVAC seven-angle sandbox baseline** (`qvac_local_first_sandbox_baseline`, mode `hardwired_demo`) as **`qvac_sandbox_baseline_context`** on the ingest payload *before* `processEvent`. It documents what “local-first” means across all seven AProof angles (policy, identity/access, operational, model identity, retrieval, deterministic, and cross-system). **`evaluateQvacSandboxBaseline` does not decide final proof status**; outcomes still flow through the normal **service rail baseline**, **QVAC policy tags**, and **seven-angle proof pipeline**.

## Policy tags and service rail

QVAC policy tags continue to be derived from fields such as `cloud_ai_used`, `api_key_used`, `data_left_device`, `execution_mode`, `model_runtime`, and `qvac_sdk`. The service rail baseline still requires **`qvac_local_first`** and **`qvac_sovereignty_ok`**. There is no separate shortcut pass/fail that bypasses the engine.

## QVAC SDK and status

- **`@qvac/sdk`** and **`@qvac/llm-llamacpp`** are real backend dependencies.
- **`GET /qvac/status`** is **read-only** integration metadata; it does not change canonical forms, hashes, or proof results.

## Demo flows (UI)

The sandbox UI exposes **three actions**:

1. **Run Clean Proof** — ingests the clean local-first QVAC scenario; expect a **conformant / verified** proof through the normal pipeline.
2. **Run Failure Proof** — ingests the sovereignty-violation scenario; expect **failed** proof and Failure Locator detail including **“QVAC local-first sovereignty violation detected”** (and related fields from the engine).
3. **Reset Demo** — calls the existing **prepare-only** sandbox reset for the QVAC template, clears demo event/proof/failure state for the workspace, and returns the UI to a ready state.

**Runtime upgrade** remains available **only for internal backend lineage tests** (third ingest in `runQvacSandboxDemo`); it is **not** a visible demo button.

## Run the stack

From the repository root:

```bash
npm run dev:stack
```

Open the app, start the demo session, then use **Run Clean Proof** / **Run Failure Proof** / **Reset Demo** and inspect Overview, Proofs, Events, Traceability, and Failure Locator.

## Tether QVAC side track

This qualifies for the Tether QVAC side track: real QVAC SDK dependencies, a single sandbox subject, local-first verification, sovereignty violation detection, deterministic proofs, and unchanged core proof semantics.

## Solana Devnet anchoring (optional, real chain)

QVAC sandbox proofs are still produced by the **normal AProof pipeline** (canonicalization, digest, seven-angle evaluation). **`ANCHOR_MODE=solana-devnet`** only affects whether a **memo transaction** is submitted to Solana Devnet for the batch root hash. **Proof hashing and digests do not change** when anchoring is enabled.

### Environment (APROOF)

Set in `APROOF/.env` (never commit secrets or keypairs):

| Variable | Purpose |
|----------|---------|
| `APROOF_DB_MODE=pglite` | Recommended local DB for demo stack (see `APROOF/.env.example`). |
| `ANCHOR_MODE=solana-devnet` | Use real Devnet memo transactions instead of sandbox-mock attestation. |
| `SOLANA_CLUSTER=devnet` | Required; non-devnet clusters are rejected. |
| `SOLANA_RPC_URL` | **Optional.** Custom Devnet RPC. If unset or blank, the backend uses the default Devnet RPC from `@solana/web3.js`. |
| `SOLANA_KEYPAIR_PATH` | Path to the **64-byte JSON keypair** used to sign Devnet transactions. |
| `SOLANA_AUTOCREATE_DEVNET_WALLET=true` | Create `SOLANA_KEYPAIR_PATH` once if missing (default path `.local/solana/anchor-devnet.json` when path not set). |
| `SOLANA_AUTO_AIRDROP_DEVNET=true` | When balance is below `SOLANA_MIN_BALANCE_LAMPORTS`, request Devnet SOL via RPC (with retries). |

Wallet paths under `.local/` and `anchor-devnet.json` / `*.keypair.json` remain **gitignored**; reuse the same file across runs unless you intentionally rotate keys.

### Wallet helpers

From `APROOF/`:

```bash
npm run solana:devnet:wallet:init
npm run solana:devnet:wallet:balance
npm run anchor:devnet:smoke
```

`anchor:devnet:smoke` exercises the same anchor coordinator as the API. If the **faucet or RPC is rate-limited or down**, the script may fail after proof generation — that is expected; do not treat a missing airdrop as invalid proof output.

### What `anchor_failed` means

When the overview snapshot shows **anchor** state as failed (for example **`anchor_failed`** at the subject level or **`failed`** on `latest_proof_snapshot.anchor_status` while proof status is still **conformant**), the **proof engine outcome is unchanged**. Typical causes:

- Devnet **airdrop** or **RPC confirmation** did not succeed in time
- Custom **`SOLANA_RPC_URL`** is misconfigured or unreachable

The UI explains this as: **anchor transaction failed because Solana devnet funding or RPC confirmation was unavailable; the AProof proof was still generated and hashed.**

### Troubleshooting

1. Run `npm run solana:devnet:wallet:balance` — if balance is zero, enable `SOLANA_AUTO_AIRDROP_DEVNET=true` or fund the wallet from another Devnet faucet.
2. Try a dedicated Devnet RPC URL via `SOLANA_RPC_URL`.
3. Confirm `SOLANA_CLUSTER=devnet` and that you are not pointing at mainnet endpoints.
