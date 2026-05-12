import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { asc, eq } from "drizzle-orm";
import { canonicalEvents, proofUnits } from "../db/schema/index.js";
import { openPgliteMemory } from "../db/pglite.js";
import { buildServer } from "./server.js";
import { QVAC_SANDBOX_TEMPLATE } from "./sandbox-scenario-runner.js";

describe("APROOF_QVAC_DEMO_MODE", () => {
  let envSnapshot: Record<string, string | undefined> = {};

  beforeEach(() => {
    envSnapshot = {
      APROOF_REQUIRE_DEVNET_FOR_DEMO: process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO,
      ANCHOR_MODE: process.env.ANCHOR_MODE,
      APROOF_QVAC_DEMO_MODE: process.env.APROOF_QVAC_DEMO_MODE,
    };
  });

  afterEach(() => {
    for (const [k, v] of Object.entries(envSnapshot)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it(
    "local mode (default) allows POST /sandbox/session for qvac_sandbox_demo when REQUIRE=1 and ANCHOR_MODE=mock",
    async () => {
    const { client, db } = await openPgliteMemory();
    delete process.env.APROOF_QVAC_DEMO_MODE;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "1";
    process.env.ANCHOR_MODE = "mock";
    try {
      const app = buildServer(db);
      const res = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(res.statusCode).toBe(201);
      await app.close();
    } finally {
      await client.close();
    }
    },
    60_000,
  );

  it("devnet mode requires solana-devnet for QVAC session when REQUIRE=1", async () => {
    const { client, db } = await openPgliteMemory();
    process.env.APROOF_QVAC_DEMO_MODE = "devnet";
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "1";
    process.env.ANCHOR_MODE = "mock";
    try {
      const app = buildServer(db);
      const res = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(res.statusCode).toBe(412);
      const body = JSON.parse(res.payload) as { error?: { code?: string } };
      expect(body.error?.code).toBe("DEMO_REQUIRES_DEVNET");
      await app.close();
    } finally {
      await client.close();
    }
  }, 60_000);

  it(
    "local mode allows clean_proof, failure_proof, prepare_only with REQUIRE=1 and mock anchor",
    async () => {
    const { client, db } = await openPgliteMemory();
    delete process.env.APROOF_QVAC_DEMO_MODE;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "1";
    process.env.ANCHOR_MODE = "mock";
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(session.statusCode).toBe(201);
      const cookieStr = Array.isArray(session.headers["set-cookie"])
        ? session.headers["set-cookie"][0]
        : session.headers["set-cookie"];
      const sessionCookie = cookieStr!.split(";")[0]!;

      for (const demo_action of ["prepare_only", "clean_proof", "failure_proof", "prepare_only"] as const) {
        const r = await app.inject({
          method: "POST",
          url: "/sandbox/reset",
          headers: { cookie: sessionCookie, "content-type": "application/json" },
          payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action },
        });
        expect(r.statusCode).toBe(200);
      }

      const subjectsRes = await app.inject({
        method: "GET",
        url: "/subjects",
        headers: { cookie: sessionCookie },
      });
      expect(subjectsRes.statusCode).toBe(200);
      const items = (JSON.parse(subjectsRes.payload) as { items: Array<{ subject_id: string }> }).items;
      const currentId = items[0]!.subject_id;

      const events = await db
        .select({ version: canonicalEvents.eventVersion })
        .from(canonicalEvents)
        .where(eq(canonicalEvents.subjectId, currentId))
        .orderBy(asc(canonicalEvents.eventVersion));
      expect(events.length).toBe(0);

      await app.close();
    } finally {
      await client.close();
    }
  },
  60_000,
);

  it("after prepare_only + clean_proof there is at least one proof unit for the subject", async () => {
    const { client, db } = await openPgliteMemory();
    delete process.env.APROOF_QVAC_DEMO_MODE;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "1";
    process.env.ANCHOR_MODE = "mock";
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      const cookieStr = Array.isArray(session.headers["set-cookie"])
        ? session.headers["set-cookie"][0]
        : session.headers["set-cookie"];
      const sessionCookie = cookieStr!.split(";")[0]!;

      const prep = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "prepare_only" },
      });
      expect(prep.statusCode).toBe(200);

      const clean = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "clean_proof" },
      });
      expect(clean.statusCode).toBe(200);

      const subjectsRes = await app.inject({
        method: "GET",
        url: "/subjects",
        headers: { cookie: sessionCookie },
      });
      const currentId = (JSON.parse(subjectsRes.payload) as { items: Array<{ subject_id: string }> }).items[0]!
        .subject_id;

      const units = await db.select().from(proofUnits).where(eq(proofUnits.subjectId, currentId));
      expect(units.length).toBeGreaterThanOrEqual(1);

      await app.close();
    } finally {
      await client.close();
    }
  }, 60_000);

  it("GET /qvac/demo/diagnose returns expected contract fields", async () => {
    const { client, db } = await openPgliteMemory();
    delete process.env.APROOF_QVAC_DEMO_MODE;
    try {
      const app = buildServer(db);
      const res = await app.inject({ method: "GET", url: "/qvac/demo/diagnose" });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload) as {
        ok: boolean;
        qvac_demo_mode: string;
        backend_port: string | number;
        qvac_subject: { external_key: string; exists: boolean };
        sandbox_routes: { session_registered: boolean; reset_registered: boolean };
        anchor: { mode: string | null; devnet_required: boolean; diagnosis: string };
        expected_actions: string[];
      };
      expect(typeof body.ok).toBe("boolean");
      expect(body.qvac_demo_mode).toBe("local");
      expect(typeof body.backend_port === "number" || typeof body.backend_port === "string").toBe(true);
      expect(body.qvac_subject.external_key).toBe("qvac_local_ai_runtime");
      expect(body.sandbox_routes.session_registered).toBe(true);
      expect(body.sandbox_routes.reset_registered).toBe(true);
      expect(body.expected_actions).toEqual(["clean_proof", "failure_proof", "prepare_only"]);
      expect(body.anchor.diagnosis.length).toBeGreaterThan(0);
      await app.close();
    } finally {
      await client.close();
    }
  }, 60_000);

  it("GET /qvac/demo/diagnose sets qvac_subject.exists true when session has QVAC row", async () => {
    const { client, db } = await openPgliteMemory();
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    delete process.env.APROOF_QVAC_DEMO_MODE;
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      const cookieStr = Array.isArray(session.headers["set-cookie"])
        ? session.headers["set-cookie"][0]
        : session.headers["set-cookie"];
      const sessionCookie = cookieStr!;

      const diag = await app.inject({
        method: "GET",
        url: "/qvac/demo/diagnose",
        headers: { cookie: sessionCookie },
      });
      expect(diag.statusCode).toBe(200);
      const body = JSON.parse(diag.payload) as { qvac_subject: { exists: boolean } };
      expect(body.qvac_subject.exists).toBe(true);
      await app.close();
    } finally {
      await client.close();
    }
  }, 60_000);
});

describe("POST /sandbox/reset UNAUTHORIZED copy", () => {
  let prevRequire: string | undefined;

  beforeEach(() => {
    prevRequire = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
  });

  afterEach(() => {
    if (prevRequire === undefined) delete process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
    else process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevRequire;
  });

  it("returns the stable aproof_session guidance message", async () => {
    const { client, db } = await openPgliteMemory();
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    try {
      const app = buildServer(db);
      const res = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "clean_proof" },
      });
      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.payload) as { error?: { message?: string } };
      expect(body.error?.message).toContain("aproof_session");
      expect(body.error?.message).toContain("Vite proxy");
      await app.close();
    } finally {
      await client.close();
    }
  });
});
