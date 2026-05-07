# AProof × QVAC Demo (frontend)

React + Vite shell for the **QVAC local AI runtime** sandbox: deterministic proof outcomes sovereignty validation, and seven-angle baselines. Always use the **dev server + proxy** for cookies and API paths (`http://127.0.0.1:5173`).

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Dev server (port 5173) — set `VITE_API_PROXY_TARGET` to the API |
| `npm run dev:qvac` | QVAC demo profile (`VITE_API_PROXY_TARGET=http://127.0.0.1:3000`, `VITE_STRICT_API_PROXY=1`, `--mode qvac`) |
| `npm run build` | Typecheck + production bundle |
| `npm run test:qvac:harness` | QVAC wiring + UI tests |

Prefer **`npm run qvac:harness:dev`** from the **repository root** so backend health and proxy checks run before the UI starts.

See root **`README.md`** and **`docs/QVAC-DEMO.md`**.
