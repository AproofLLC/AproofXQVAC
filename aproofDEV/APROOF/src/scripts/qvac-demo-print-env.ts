import { resolveListenPortFromEnv } from "../config/runtime-env.js";
import { resolveQvacDemoMode } from "../http/qvac-demo-sandbox-gate.js";

const { port, source } = resolveListenPortFromEnv();

console.log("— AProof QVAC demo (default npm run dev:qvac = Solana devnet) —");
console.log(`Current resolved QVAC demo mode: ${resolveQvacDemoMode()} (unset defaults to local for gate helpers only)`);
console.log(`listen port: ${port} (source: ${source})  # override with PORT= or APROOF_PORT=`);
console.log("APROOF_DB_MODE=pglite");
console.log("Default dev script: ANCHOR_MODE=solana-devnet APROOF_QVAC_DEMO_MODE=devnet (+ RPC + wallet — see package.json dev:qvac)");
console.log("Mock/sandbox-only stack: npm run dev:qvac:local  (ANCHOR_MODE=mock)");
console.log("# Legacy bypass (optional): APROOF_REQUIRE_DEVNET_FOR_DEMO=0");
console.log("");
console.log("Frontend (Vite): leave VITE_API_BASE_URL empty; set:");
console.log("  VITE_API_PROXY_TARGET=http://127.0.0.1:" + port);
console.log("  VITE_STRICT_API_PROXY=1");
console.log("Or: npm run dev:qvac");
