import "../src/config/load-env.js";

const BASE = (process.env.APROOF_SMOKE_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
const TEMPLATE = "qvac_sandbox_demo";

function collectSetCookieHeaders(res: Response): string[] {
  const h = res.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof h.getSetCookie === "function") {
    return h.getSetCookie();
  }
  const single = res.headers.get("set-cookie");
  return single ? [single] : [];
}

function jarFromSetCookies(headers: string[]): string[] {
  const out: string[] = [];
  for (const line of headers) {
    const first = line.split(";")[0]?.trim();
    if (first) out.push(first);
  }
  return out;
}

async function main(): Promise<void> {
  const health = await fetch(`${BASE}/health`);
  const healthText = await health.text();
  console.log("\n=== GET /health ===");
  console.log(`status=${health.status}`);
  console.log(`body=${healthText}`);
  if (!health.ok) {
    process.exit(1);
  }

  const jar: string[] = [];
  const sessionRes = await fetch(`${BASE}/sandbox/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ template: TEMPLATE }),
  });
  jar.push(...jarFromSetCookies(collectSetCookieHeaders(sessionRes)));
  const sessionText = await sessionRes.text();
  console.log("\n=== POST /sandbox/session ===");
  console.log(`status=${sessionRes.status}`);
  let sessionParsed: unknown = sessionText;
  try {
    sessionParsed = sessionText ? JSON.parse(sessionText) : null;
  } catch {
    /* keep raw */
  }
  console.log(`body=${typeof sessionParsed === "string" ? sessionParsed : JSON.stringify(sessionParsed, null, 2)}`);
  if (!sessionRes.ok) {
    process.exit(1);
  }

  function cookieHeader(): HeadersInit {
    return jar.length ? { cookie: jar.join("; ") } : {};
  }

  async function postReset(label: string, body: Record<string, unknown>): Promise<void> {
    const res = await fetch(`${BASE}/sandbox/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...cookieHeader() },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      /* keep raw */
    }
    console.log(`\n=== POST /sandbox/reset ${label} ===`);
    console.log(`status=${res.status}`);
    console.log(`body=${typeof parsed === "string" ? parsed : JSON.stringify(parsed, null, 2)}`);
    if (!res.ok) {
      process.exit(1);
    }
  }

  await postReset("prepare_only (1)", { template: TEMPLATE, demo_action: "prepare_only" });
  await postReset("clean_proof", { template: TEMPLATE, demo_action: "clean_proof" });
  await postReset("prepare_only (2)", { template: TEMPLATE, demo_action: "prepare_only" });
  await postReset("failure_proof", { template: TEMPLATE, demo_action: "failure_proof" });
  await postReset("prepare_only (3)", { template: TEMPLATE, demo_action: "prepare_only" });
}

void main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
