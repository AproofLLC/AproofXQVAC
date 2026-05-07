# QVAC demo — Solana anchoring modes

AProof separates **proof generation** (canonical events, digests, seven-angle evaluation) from **optional chain attestation**. Proof hashing, canonicalization, QVAC baselines, and validity rules are unchanged by anchoring configuration.

## Two QVAC demo modes (`APROOF_QVAC_DEMO_MODE`)

| Mode | Purpose | On-chain behavior | Typical UI network label |
|------|---------|-------------------|---------------------------|
| **`local`** (default) | Fast QVAC sandbox; proofs and **sandbox/local** anchor batches only | Does **not** submit Solana RPC calls, even if `ANCHOR_MODE=solana-devnet` | **Sandbox** / local demo — not Solana devnet |
| **`devnet`** | Reviewer / integration demos with **real** devnet memos | Submits memo transactions when `ANCHOR_MODE=solana-devnet` + funded wallet | **solana-devnet** only when `tx_signature` is present |

### Local demo (`APROOF_QVAC_DEMO_MODE=local`)

- `npm run dev:qvac` sets this by default.
- **`/sandbox/reset`** does not wait on live Solana; coordinator uses the fast sandbox path (`local_demo_sandbox` confirmation).
- Do **not** describe this as “Solana devnet anchoring” in product copy — there is no devnet transaction.

### Real devnet (`APROOF_QVAC_DEMO_MODE=devnet`)

Required together:

- `APROOF_QVAC_DEMO_MODE=devnet`
- `ANCHOR_MODE=solana-devnet`
- `SOLANA_CLUSTER=devnet`
- `SOLANA_RPC_URL` — use a reliable RPC (public devnet often rate-limits)
- `SOLANA_KEYPAIR_PATH` — signer JSON (or `SOLANA_AUTOCREATE_DEVNET_WALLET=true` for a generated key under `.local/…`)

**Startup:** with `APROOF_QVAC_DEMO_MODE=devnet`, the API process runs **`assessQvacDevnetReadiness`** before listening. It checks wallet path (create if allowed), balance, optional airdrop (`SOLANA_AUTO_AIRDROP_DEVNET=true`), and prints **`READY_FOR_DEVNET_ANCHOR`** context. If funding/RPC prevents readiness, the process exits — it does not pretend anchoring works.

**Success criteria:** devnet anchoring is only “real” when a **`tx_signature`** (and explorer URL from the writer) exists. Batches without a signature are **not** surfaced as `network: solana-devnet` in the product proof metadata.

### Readiness CLI

From `APROOF/` (or repo root via `npm run qvac:devnet:ready`):

```bash
npm run qvac:devnet:ready
```

Prints environment, wallet, balance, optional memo smoke (`QVAC_DEVNET_READY_SUBMIT_MEMO=1`), and **`READY_FOR_DEVNET_ANCHOR=true|false`**.

## POST /events — local fast budget

For `APROOF_QVAC_DEMO_MODE=local`, the ingest handler races the sandbox anchor coordinator against a **2s** budget. If the coordinator is slow, the response may show `anchor_status: anchor_pending` while a background coordinator run finishes (serialized per subject to avoid duplicate batches).

## Devnet frictions (expected)

Public **`api.devnet.solana.com`** often **rate-limits** (HTTP 429). Airdrops can fail. User-facing copy includes:

- **“Solana devnet funding/RPC unavailable…”**
- **“Anchor transaction failed because Solana devnet funding or RPC confirmation was unavailable…”**
- **“Solana devnet transaction pending or confirmation stalled…”** (timeouts / blockhash expiration)

**Anchor failure does not invalidate a proof** — proof status and digests remain valid independently.

## Operations checklist

1. **Local:** `npm run dev:qvac` — no wallet required.
2. **Devnet:** `npm run qvac:devnet:ready` then start with `APROOF_QVAC_DEMO_MODE=devnet` and Solana env vars.
3. `npm run solana:devnet:wallet:init` / `wallet:balance` (from `APROOF/`) as needed.
4. `npm run anchor:devnet:diagnose` — RPC + wallet probe.

## Security

Never commit keypairs or `.env` with secrets. Paths under `.local/` are gitignored by convention.
