# QVAC demo — Solana anchoring modes

AProof separates **proof generation** (canonical events, digests, seven-angle evaluation) from **optional chain attestation**. Proof hashing, canonicalization, QVAC baselines, and validity rules are unchanged by anchoring configuration.

## Two QVAC demo modes (`APROOF_QVAC_DEMO_MODE`)

| Mode | Purpose | On-chain behavior | Typical UI network label |
|------|---------|-------------------|---------------------------|
| **`local`** | **`dev:qvac:local`**: fast QVAC loop; **mock** anchoring | Simulated sandbox batches only | **sandbox** / local coordinator |
| **`devnet`** | **`dev:qvac`**: devnet demo script sets this with **`solana-devnet`** | Memo transactions when wallet + RPC healthy | **solana-devnet** |

### Backend script profiles

- **`npm run dev:qvac`** (default backend demo script) sets **`APROOF_QVAC_DEMO_MODE=devnet`** and **`ANCHOR_MODE=solana-devnet`** with public devnet RPC defaults — real memo transactions when funding/RPC succeed; startup runs devnet readiness.  
- **`npm run dev:qvac:local`** sets **`APROOF_QVAC_DEMO_MODE=local`** and **`ANCHOR_MODE=mock`** — **sandbox / simulated** anchoring only (no chain); fastest offline loop.  
- If you mix **`APROOF_QVAC_DEMO_MODE=local`** with **`ANCHOR_MODE=solana-devnet`**, the coordinator still uses **real devnet** for on-chain writes. Devnet RPC/confirmation failures are persisted honestly; they never silently masquerade as sandbox success.

### Real devnet (`APROOF_QVAC_DEMO_MODE=devnet`)

Required together:

- `APROOF_QVAC_DEMO_MODE=devnet`
- `ANCHOR_MODE=solana-devnet`
- `SOLANA_CLUSTER=devnet`
- `SOLANA_RPC_URL` — use a reliable RPC (public devnet often rate-limits)
- `SOLANA_KEYPAIR_PATH` — signer JSON (or `SOLANA_AUTOCREATE_DEVNET_WALLET=true` for a generated key under `.local/…`)

**Startup:** with `ANCHOR_MODE=solana-devnet` or `APROOF_QVAC_DEMO_MODE=devnet`, the API process runs **`assessQvacDevnetReadiness`** before listening. It checks wallet path or `SOLANA_WALLET_SECRET` (create if allowed), balance, optional airdrop (`SOLANA_AUTO_AIRDROP_DEVNET=true`), and prints **`READY_FOR_DEVNET_ANCHOR`** context. If funding/RPC prevents readiness, the process exits — it does not pretend anchoring works.

**Success criteria:** devnet anchoring is confirmed when a **`tx_signature`** (and explorer URL from the writer) exists. Failed devnet attempts still surface as `network: solana-devnet` with failure step/reason, not as sandbox.

### Readiness CLI

From `APROOF/` (or repo root via `npm run qvac:devnet:ready`):

```bash
npm run qvac:devnet:ready
```

Prints environment, wallet, balance, optional memo smoke (`QVAC_DEVNET_READY_SUBMIT_MEMO=1`), and **`READY_FOR_DEVNET_ANCHOR=true|false`**.

## POST /events / sandbox ingest — blocking behavior

For **`APROOF_QVAC_DEMO_MODE=local`** (mock coordinator), `POST /events` may use a **short local budget** so the UI stays snappy; you may briefly see **`anchor_pending`** until refresh.

When **`ANCHOR_MODE=solana-devnet`** or **`APROOF_QVAC_DEMO_MODE=devnet`**, the default is to **await** real coordinator work so first response includes persisted anchor metadata when RPC succeeds (override with **`APROOF_ANCHOR_BLOCKING=false`** if you explicitly want fire-and-forget).

## Devnet frictions (expected)

Public **`api.devnet.solana.com`** often **rate-limits** (HTTP 429). Airdrops can fail. User-facing copy includes:

- **“Solana devnet funding/RPC unavailable…”**
- **“Anchor transaction failed because Solana devnet funding or RPC confirmation was unavailable…”**
- **“Solana devnet transaction pending or confirmation stalled…”** (timeouts / blockhash expiration)

**Anchor failure does not invalidate a proof** — proof status and digests remain valid independently.

## On-chain fields (devnet success)

Persisted payloads may include **`tx_signature`**, Solana **`explorer_url`**, **`anchor_batch_id`**, commitment metadata, **`anchor_root_hash`**, and per-proof **`proof_digest`** / identifiers — all **attestation** aids; they do not redefine mathematical proof validity.

## Operations checklist

1. **Sandbox-only:** `npm run dev:qvac:local` — no wallet required.  
2. **Devnet (default `dev:qvac` script):** ensure `npm run qvac:devnet:ready` passes with your env, or rely on script defaults + autocreated wallet.
3. `npm run solana:devnet:wallet:init` / `wallet:balance` (from `APROOF/`) as needed.
4. `npm run anchor:devnet:diagnose` — RPC + wallet probe.

## Security

Never commit keypairs or `.env` with secrets. Paths under `.local/` are gitignored by convention.
