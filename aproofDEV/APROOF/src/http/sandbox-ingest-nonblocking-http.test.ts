import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import * as sandboxAnchorSer from "../anchor/sandbox-anchor-serialized.js";
import { openPgliteMemory } from "../db/pglite.js";
import { buildServer } from "./server.js";
import { QVAC_SANDBOX_TEMPLATE } from "./sandbox-scenario-runner.js";

describe("sandbox ingest + non-blocking anchor coordinator", () => {
  let envSnap: Record<string, string | undefined>;

  beforeEach(() => {
    envSnap = {
      APROOF_ANCHOR_BLOCKING: process.env.APROOF_ANCHOR_BLOCKING,
      APROOF_REQUIRE_DEVNET_FOR_DEMO: process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO,
      ANCHOR_MODE: process.env.ANCHOR_MODE,
    };
    process.env.APROOF_ANCHOR_BLOCKING = "false";
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    process.env.ANCHOR_MODE = "mock";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const [k, v] of Object.entries(envSnap)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("POST /sandbox/reset returns before a hanging coordinator when APROOF_ANCHOR_BLOCKING=false", async () => {
    const hang = new Promise<{ batchesCreated: number }>(() => {});
    vi.spyOn(sandboxAnchorSer, "runSandboxAnchorCoordinatorSerialized").mockReturnValue(hang);

    const { client, db } = await openPgliteMemory();
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(session.statusCode).toBe(201);
      const cookieHeader = session.headers["set-cookie"];
      const cookieStr = Array.isArray(cookieHeader) ? cookieHeader[0] : cookieHeader;
      const sessionCookie = cookieStr!.split(";")[0]!;

      const t0 = performance.now();
      const reset = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "clean_proof" },
      });
      const ms = performance.now() - t0;

      expect(reset.statusCode).toBe(200);
      expect(ms).toBeLessThan(8000);
      expect(sandboxAnchorSer.runSandboxAnchorCoordinatorSerialized).toHaveBeenCalled();
      await app.close();
    } finally {
      await client.close();
    }
  }, 60_000);
});
