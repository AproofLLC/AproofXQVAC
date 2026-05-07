#!/usr/bin/env node
/**
 * Direct backend smoke for POST /sandbox/session + QVAC /sandbox/reset actions.
 * Uses APROOF_SMOKE_BASE_URL (default http://127.0.0.1:3000).
 */
/* eslint-disable no-console */

const BASE = (process.env.APROOF_SMOKE_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
const TEMPLATE = "qvac_sandbox_demo";

function collectSetCookieHeaders(res) {
  const h = res.headers;
  if (typeof h.getSetCookie === "function") return h.getSetCookie();
  const single = h.get("set-cookie");
  return single ? [single] : [];
}

function jarFromSetCookies(headers) {
  const out = [];
  for (const line of headers) {
    const first = line.split(";")[0]?.trim();
    if (first) out.push(first);
  }
  return out;
}

async function timed(label, fn) {
  const t0 = performance.now();
  const r = await fn();
  const ms = Math.round(performance.now() - t0);
  return { ...r, durationMs: ms, label };
}

async function main() {
  const health = await fetch(`${BASE}/health`);
  const healthText = await health.text();
  console.log("\n=== GET /health ===");
  console.log(`status=${health.status} body=${healthText}`);
  if (!health.ok) process.exit(1);

  const jar = [];
  const sessionRes = await fetch(`${BASE}/sandbox/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ template: TEMPLATE }),
  });
  jar.push(...jarFromSetCookies(collectSetCookieHeaders(sessionRes)));
  const sessionText = await sessionRes.text();
  let sessionBody = null;
  try {
    sessionBody = sessionText ? JSON.parse(sessionText) : null;
  } catch {
    sessionBody = sessionText;
  }
  console.log("\n=== POST /sandbox/session ===");
  console.log(`status=${sessionRes.status}`);
  console.log(typeof sessionBody === "object" ? JSON.stringify(sessionBody, null, 2) : sessionBody);
  if (!sessionRes.ok) process.exit(1);

  const subjectId = sessionBody?.primary_subject_id;
  if (typeof subjectId !== "string") {
    console.error("missing primary_subject_id");
    process.exit(1);
  }

  function cookieHeader() {
    return jar.length ? { cookie: jar.join("; ") } : {};
  }

  async function proofCount() {
    const r = await fetch(`${BASE}/subjects/${subjectId}/proofs?limit=200&offset=0`, {
      headers: { ...cookieHeader() },
    });
    const text = await r.text();
    let j = null;
    try {
      j = text ? JSON.parse(text) : null;
    } catch {
      j = { raw: text };
    }
    const items = j?.items;
    const n = Array.isArray(items) ? items.length : null;
    return { status: r.status, json: j, proofCount: n };
  }

  async function postReset(label, body) {
    return timed(label, async () => {
      const res = await fetch(`${BASE}/sandbox/reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...cookieHeader() },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      let parsed = text;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        /* keep text */
      }
      const pc = await proofCount();
      return {
        status: res.status,
        body: parsed,
        proofCount: pc.proofCount,
        failures: Array.isArray(pc.json?.items)
          ? pc.json.items.filter((u) => u?.status === "violated").length
          : null,
      };
    });
  }

  const steps = [
    ["prepare_only (1)", { template: TEMPLATE, demo_action: "prepare_only" }],
    ["clean_proof", { template: TEMPLATE, demo_action: "clean_proof" }],
    ["prepare_only (2)", { template: TEMPLATE, demo_action: "prepare_only" }],
    ["failure_proof", { template: TEMPLATE, demo_action: "failure_proof" }],
    ["prepare_only (3)", { template: TEMPLATE, demo_action: "prepare_only" }],
  ];

  for (const [label, body] of steps) {
    const r = await postReset(label, body);
    console.log(`\n=== POST /sandbox/reset ${r.label} ===`);
    console.log(`status=${r.status} durationMs=${r.durationMs}`);
    console.log(`proofCount=${r.proofCount} failureLikeCount=${r.failures}`);
    console.log(typeof r.body === "object" ? JSON.stringify(r.body, null, 2) : r.body);
    if (r.status >= 500) {
      console.error("FAIL: HTTP 5xx from /sandbox/reset");
      process.exit(1);
    }
    if (!r.status || r.status < 200 || r.status >= 300) {
      console.error("FAIL: non-2xx from /sandbox/reset");
      process.exit(1);
    }
  }

  console.log("\n=== qvac:reset:smoke PASS ===\n");
}

void main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
