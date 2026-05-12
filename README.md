# AProof × QVAC Demo Harness

**Public deterministic-governance demo:** this monorepo packages a **runnable QVAC integration** with AProof-style **seven-angle verification**, **lineage / traceability**, and **optional Solana devnet anchoring**.

It is **not** the full production AProof engine, enterprise orchestration stack, or private governance infrastructure. Treat **`aproofDEV/`** as the **project root** for installs, scripts, and docs index.

| Start here | Purpose |
|------------|---------|
| **[`aproofDEV/README.md`](./aproofDEV/README.md)** | Full harness guide: QVAC (`@qvac/sdk`, local-first), scenarios, angles, anchoring, public boundary |
| **[`aproofDEV/docs/ARCHITECTURE.md`](./aproofDEV/docs/ARCHITECTURE.md)** | High-level architecture (public-safe diagram) |
| **[`aproofDEV/docs/QVAC-ANGLES.md`](./aproofDEV/docs/QVAC-ANGLES.md)** | Seven angles, baselines, failure localization |
| **[`aproofDEV/docs/QVAC-ANCHORING.md`](./aproofDEV/docs/QVAC-ANCHORING.md)** | Sandbox vs devnet; proof validity vs anchor |
| **[`aproofDEV/PUBLIC_RELEASE_CHECKLIST.md`](./aproofDEV/PUBLIC_RELEASE_CHECKLIST.md)** | Safe publish checklist |

## Repository layout

| Path | Role |
|------|------|
| **[`aproofDEV/APROOF`](./aproofDEV/APROOF)** | Backend: Fastify API, deterministic proof pipeline, QVAC adapter, optional devnet anchor |
| **[`aproofDEV/frontend`](./aproofDEV/frontend)** | Vite + React: proofs UI, traceability, anchor metadata |
| **[`aproofDEV/docs`](./aproofDEV/docs)** | Harness-focused documentation |
| **[`aproofDEV/scripts`](./aproofDEV/scripts)** | Dev stack, integrity, QVAC harness scripts |

## Quick start (working tree root = `aproofDEV/`)

**Prerequisites:** Node.js **20+**.

```bash
cd aproofDEV
npm install
npm run qvac:harness:dev
```

Open **`http://127.0.0.1:5173`** (use Vite only so the API proxy and cookies behave). Optional: `npm run integrity` from `aproofDEV/`.

For API + UI + devnet-profile stack, see **`aproofDEV/README.md`** (`dev:stack`, environment templates).

## License

See **[`LICENSE`](./LICENSE)** (MIT).
