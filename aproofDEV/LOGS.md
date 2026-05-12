# Verification notes (public demo)

This file is a **placeholder** for human-readable verification notes. It must **not** contain secrets, wallet key material, private RPC keys, or internal-only operational data.

Automated harness runs append timestamped summaries to **`LOGS.local.md`** (gitignored). To reproduce checks locally:

```bash
npm run integrity
npm run qvac:harness:verify
```

For the full release gate (longer):

```bash
npm run harness:repo
```

See **`docs/QVAC-HARNESS.md`** and **`PUBLIC_RELEASE_CHECKLIST.md`**.
