import "../src/config/load-env.js";
import { resolveListenPortFromEnv } from "../src/config/runtime-env.js";

const { port } = resolveListenPortFromEnv();
const base = (process.env.APROOF_DIAGNOSE_BASE_URL ?? `http://127.0.0.1:${port}`).replace(/\/+$/, "");
const url = `${base}/qvac/demo/diagnose`;

async function main() {
  const r = await fetch(url);
  const text = await r.text();
  console.log(`GET ${url} → HTTP ${r.status}`);
  let parsed: unknown = text;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    /* raw */
  }
  console.log(typeof parsed === "string" ? parsed : JSON.stringify(parsed, null, 2));
  if (!r.ok) process.exit(1);
}

void main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
