import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { baselines, anchorBatchItems, canonicalEvents, proofUnits } from "../db/schema/index.js";
import { openPgliteMemory } from "../db/pglite.js";
import * as sandboxAnchorSer from "../anchor/sandbox-anchor-serialized.js";
import { signUp } from "./auth-session.js";
import { buildSubjectOverview } from "./overview-read-model.js";
import { buildServer } from "./server.js";
import {
  QVAC_SANDBOX_DISPLAY_NAME,
  QVAC_SANDBOX_SUBJECT_ID,
  QVAC_SANDBOX_TEMPLATE,
  qvacSovereigntyPolicyTags,
  runSandboxScenario,
} from "./sandbox-scenario-runner.js";
import * as sandboxScenarioRunner from "./sandbox-scenario-runner.js";
import { QVAC_FAILURE_EXPECTED_FAILED, QVAC_FAILURE_EXPECTED_PASSED } from "../qvac/qvac-scenarios.js";

async function aggregateStatusForVersion(
  db: Parameters<typeof buildSubjectOverview>[0],
  params: { subjectId: string; version: number },
): Promise<"conformant" | "violated" | "flagged" | "unverifiable"> {
  const [event] = await db
    .select({ eventId: canonicalEvents.eventId })
    .from(canonicalEvents)
    .where(
      and(
        eq(canonicalEvents.subjectId, params.subjectId),
        eq(canonicalEvents.eventVersion, params.version),
      ),
    )
    .limit(1);
  expect(event?.eventId).toBeDefined();
  const units = await db
    .select({ status: proofUnits.status })
    .from(proofUnits)
    .where(eq(proofUnits.eventId, event!.eventId));
  if (units.some((u) => u.status === "violated")) return "violated";
  if (units.some((u) => u.status === "flagged")) return "flagged";
  if (units.some((u) => u.status === "conformant")) return "conformant";
  return "unverifiable";
}

describe("QVAC sandbox demo", () => {
  it("lists QVAC SDK and llama binding as installed dependencies", async () => {
    const raw = await readFile(resolve("package.json"), "utf8");
    const pkg = JSON.parse(raw) as { dependencies?: Record<string, string> };
    expect(pkg.dependencies?.["@qvac/sdk"]).toBeDefined();
    expect(pkg.dependencies?.["@qvac/llm-llamacpp"]).toBeDefined();
  });

  it("qvacAdapter imports @qvac/sdk", async () => {
    const src = await readFile(resolve("src/qvac/qvacAdapter.ts"), "utf8");
    expect(src).toMatch(/from\s+["']@qvac\/sdk["']/);
  });

  it("derives sovereignty tags from QVAC scalars", () => {
    expect(
      qvacSovereigntyPolicyTags({
        cloud_ai_used: false,
        api_key_used: false,
        data_left_device: false,
        execution_mode: "local",
        model_runtime: "qvac",
        qvac_sdk: true,
      }),
    ).toEqual(["qvac_local_first", "qvac_sovereignty_ok"]);
    expect(
      qvacSovereigntyPolicyTags({
        cloud_ai_used: true,
        api_key_used: true,
        data_left_device: true,
        execution_mode: "local",
        model_runtime: "qvac",
        qvac_sdk: true,
      }),
    ).toEqual(["cloud_ai_used", "api_key_used", "data_left_device"]);
  });

  it("exposes full QVAC integration status from GET /qvac/status", async () => {
    const isolateKeys = [
      "ANCHOR_MODE",
      "APROOF_QVAC_DEMO_MODE",
      "SOLANA_RPC_URL",
      "SOLANA_CLUSTER",
      "SOLANA_KEYPAIR_PATH",
      "SOLANA_TARGET_BALANCE_SOL",
      "SOLANA_AUTO_AIRDROP_DEVNET",
    ] as const;
    const prev: Partial<Record<(typeof isolateKeys)[number], string | undefined>> = {};
    for (const k of isolateKeys) {
      prev[k] = process.env[k];
      delete process.env[k];
    }
    const { client, db } = await openPgliteMemory();
    try {
      const app = buildServer(db);
      const res = await app.inject({ method: "GET", url: "/qvac/status" });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload) as {
        installed: boolean;
        provider: string;
        mode: string;
        capabilities: string[];
        sandbox_subject_id: string;
        demo_mode?: string;
        anchor_mode_env?: string;
        anchor_display?: string;
      };
      expect(body).toMatchObject({
        installed: true,
        provider: "qvac",
        mode: "local-first",
        capabilities: ["llm_inference"],
        sandbox_subject_id: QVAC_SANDBOX_SUBJECT_ID,
        demo_mode: "local",
        anchor_display: "local_sandbox",
        effective_qvac_anchor_mode: "local_sandbox",
      });
      expect(body.anchor_mode_env).toBeTruthy();
      await app.close();
    } finally {
      for (const k of isolateKeys) {
        if (prev[k] !== undefined) process.env[k] = prev[k];
        else delete process.env[k];
      }
      await client.close();
    }
  });

  it("GET /qvac/status reports effective_qvac_anchor_mode=solana_devnet when local demo + ANCHOR_MODE=solana-devnet", async () => {
    const prev = {
      ANCHOR_MODE: process.env.ANCHOR_MODE,
      APROOF_QVAC_DEMO_MODE: process.env.APROOF_QVAC_DEMO_MODE,
    };
    process.env.ANCHOR_MODE = "solana-devnet";
    process.env.APROOF_QVAC_DEMO_MODE = "local";
    const { client, db } = await openPgliteMemory();
    try {
      const app = buildServer(db);
      const res = await app.inject({ method: "GET", url: "/qvac/status" });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload) as {
        effective_qvac_anchor_mode?: string;
        anchor_display?: string;
        qvac_anchor_network?: string;
        qvac_anchor_ui_mode?: string;
      };
      expect(body.effective_qvac_anchor_mode).toBe("solana_devnet");
      expect(body.anchor_display).toBe("solana_devnet");
      expect(body.qvac_anchor_network).toBe("solana-devnet");
      expect(body.qvac_anchor_ui_mode).toBe("solana-devnet");
      await app.close();
    } finally {
      process.env.ANCHOR_MODE = prev.ANCHOR_MODE;
      process.env.APROOF_QVAC_DEMO_MODE = prev.APROOF_QVAC_DEMO_MODE;
      await client.close();
    }
  });

  it("HTTP session seeds empty QVAC workspace; targeted actions run through normal pipeline", async () => {
    const { client, db } = await openPgliteMemory();
    const prevGuard = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(session.statusCode).toBe(201);
      const setCookie = session.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      const sessionCookie = cookieStr!.split(";")[0]!;
      const sessionBody = JSON.parse(session.payload) as {
        primary_subject_id: string;
        subject_ids: string[];
        template: string;
        organization_id: string;
        environment_id: string;
      };
      expect(sessionBody.template).toBe(QVAC_SANDBOX_TEMPLATE);
      expect(sessionBody.subject_ids).toEqual([sessionBody.primary_subject_id]);

      const subjectsRes = await app.inject({
        method: "GET",
        url: "/subjects",
        headers: { cookie: sessionCookie },
      });
      expect(subjectsRes.statusCode).toBe(200);
      const subjectsBody = JSON.parse(subjectsRes.payload) as {
        items: Array<{
          subject_id: string;
          subject_type: string;
          external_key: string | null;
          display_name: string | null;
        }>;
      };
      expect(subjectsBody.items.map((s) => s.external_key)).toEqual([QVAC_SANDBOX_SUBJECT_ID]);
      expect(subjectsBody.items.map((s) => s.subject_type)).toEqual(["service"]);
      expect(subjectsBody.items[0]!.display_name).toBe(QVAC_SANDBOX_DISPLAY_NAME);

      const baselinesRes = await app.inject({
        method: "GET",
        url: `/subjects/${sessionBody.primary_subject_id}/baselines`,
        headers: { cookie: sessionCookie },
      });
      expect(baselinesRes.statusCode).toBe(200);
      const baselinesBody = JSON.parse(baselinesRes.payload) as {
        baselines: Array<{
          angle: string;
          baseline_summary: string;
          required: boolean;
          metadata: Record<string, unknown>;
        }>;
        qvac_sandbox_baseline?: {
          baseline_id: string;
          enforcement_mode: string;
          subject_external_key: string;
          environment: string;
        };
      };
      expect(baselinesBody.qvac_sandbox_baseline?.baseline_id).toBe("qvac_local_first_sandbox_baseline");
      expect(baselinesBody.qvac_sandbox_baseline?.enforcement_mode).toBe("hardwired_demo");
      expect(baselinesBody.qvac_sandbox_baseline?.subject_external_key).toBe("qvac_local_ai_runtime");
      expect(baselinesBody.qvac_sandbox_baseline?.environment).toBe("sandbox");
      expect(baselinesBody.baselines).toHaveLength(7);
      expect(baselinesBody.baselines.every((b) => b.required === true)).toBe(true);
      expect(baselinesBody.baselines.every((b) => b.baseline_summary === "QVAC hardwired sandbox baseline active")).toBe(
        true,
      );
      const pol = baselinesBody.baselines.find((b) => b.angle === "policy_integrity");
      const listPolicyDef = pol?.metadata.qvac_angle_definition as {
        required_tags?: string[];
        requires?: Record<string, unknown>;
      };
      expect(listPolicyDef?.required_tags).toEqual(
        expect.arrayContaining(["qvac_local_first", "qvac_sovereignty_ok"]),
      );

      let eventRows = await db
        .select({ version: canonicalEvents.eventVersion })
        .from(canonicalEvents)
        .where(eq(canonicalEvents.subjectId, sessionBody.primary_subject_id))
        .orderBy(asc(canonicalEvents.eventVersion));
      expect(eventRows.length).toBe(0);

      const [polBaseline] = await db
        .select({ definition: baselines.definition })
        .from(baselines)
        .where(
          and(
            eq(baselines.subjectId, sessionBody.primary_subject_id),
            eq(baselines.angle, "policy_integrity"),
          ),
        )
        .limit(1);
      const polDef = polBaseline!.definition as { required_tags?: string[] };
      expect(polDef.required_tags).toEqual(expect.arrayContaining(["qvac_local_first", "qvac_sovereignty_ok"]));

      const cleanReplay = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "clean_proof" },
      });
      expect(cleanReplay.statusCode).toBe(200);
      const cleanBody = JSON.parse(cleanReplay.payload) as { qvac_demo_primary_proof_id?: string };
      expect(cleanBody.qvac_demo_primary_proof_id).toEqual(expect.any(String));
      eventRows = await db
        .select({ version: canonicalEvents.eventVersion })
        .from(canonicalEvents)
        .where(eq(canonicalEvents.subjectId, sessionBody.primary_subject_id))
        .orderBy(asc(canonicalEvents.eventVersion));
      expect(eventRows.length).toBe(1);
      await expect(
        aggregateStatusForVersion(db, { subjectId: sessionBody.primary_subject_id, version: 1 }),
      ).resolves.toBe("conformant");

      const ovClean = await buildSubjectOverview(db, {
        subjectId: sessionBody.primary_subject_id,
        organizationId: sessionBody.organization_id,
        environmentId: sessionBody.environment_id,
        environmentName: "testnet",
      });
      expect(ovClean?.latest_proof_snapshot.status).toBe("conformant");

      const failReplay = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "failure_proof" },
      });
      expect(failReplay.statusCode).toBe(200);
      eventRows = await db
        .select({ version: canonicalEvents.eventVersion, eventId: canonicalEvents.eventId })
        .from(canonicalEvents)
        .where(eq(canonicalEvents.subjectId, sessionBody.primary_subject_id))
        .orderBy(asc(canonicalEvents.occurredAt));
      expect(eventRows.length).toBe(2);
      const [violator] = await db
        .select({ eventId: proofUnits.eventId })
        .from(proofUnits)
        .where(
          and(eq(proofUnits.subjectId, sessionBody.primary_subject_id), eq(proofUnits.status, "violated")),
        )
        .limit(1);
      expect(violator?.eventId).toBeDefined();
      const failEventId = violator!.eventId;
      const failUnits = await db
        .select({ status: proofUnits.status, angle: proofUnits.angle })
        .from(proofUnits)
        .where(eq(proofUnits.eventId, failEventId));
      const violatedAngles = failUnits.filter((u) => u.status === "violated").map((u) => u.angle);
      const conformantAngles = failUnits.filter((u) => u.status === "conformant").map((u) => u.angle);
      expect([...new Set(violatedAngles)].sort()).toEqual([...QVAC_FAILURE_EXPECTED_FAILED].sort());
      expect([...new Set(conformantAngles)].sort()).toEqual([...QVAC_FAILURE_EXPECTED_PASSED].sort());

      const ovFail = await buildSubjectOverview(db, {
        subjectId: sessionBody.primary_subject_id,
        organizationId: sessionBody.organization_id,
        environmentId: sessionBody.environment_id,
        environmentName: "testnet",
      });
      expect(ovFail?.latest_proof_snapshot.status === "violated" || ovFail?.latest_proof_snapshot.status === "flagged").toBe(
        true,
      );

      const failuresRes = await app.inject({
        method: "GET",
        url: `/subjects/${sessionBody.primary_subject_id}/failures`,
        headers: { cookie: sessionCookie },
      });
      expect(failuresRes.statusCode).toBe(200);
      const failuresBody = JSON.parse(failuresRes.payload) as { items: Array<{ failure_id: string }> };
      expect(failuresBody.items.length).toBeGreaterThan(0);
      let sovereigntyDetail: string | undefined;
      let sawBaselineHint = false;
      for (const f of failuresBody.items) {
        const fr = await app.inject({
          method: "GET",
          url: `/failures/${f.failure_id}`,
          headers: { cookie: sessionCookie },
        });
        expect(fr.statusCode).toBe(200);
        const fd = JSON.parse(fr.payload) as { failure_overview?: { detail: string }; angle?: string };
        if (fd.failure_overview?.detail?.includes("QVAC local-first sovereignty violation detected")) {
          sovereigntyDetail = fd.failure_overview.detail;
          sawBaselineHint = true;
          expect(fd.angle).toBe("policy_integrity");
          break;
        }
      }
      expect(sawBaselineHint).toBe(true);
      expect(sovereigntyDetail).toEqual(expect.stringMatching(/cloud|API|device|leaving/i));

      const eventsRes = await app.inject({
        method: "GET",
        url: `/subjects/${sessionBody.primary_subject_id}/events`,
        headers: { cookie: sessionCookie },
      });
      expect(eventsRes.statusCode).toBe(200);
      const eventsBody = JSON.parse(eventsRes.payload) as {
        items: Array<{ version: number; event_id: string; occurred_at?: string }>;
      };
      const byTime = [...eventsBody.items].sort((a, b) =>
        String(a.occurred_at ?? "").localeCompare(String(b.occurred_at ?? "")),
      );
      const firstIngested = byTime[0];
      expect(firstIngested?.event_id).toBeDefined();
      const evDetail = await app.inject({
        method: "GET",
        url: `/events/${firstIngested!.event_id}`,
        headers: { cookie: sessionCookie },
      });
      expect(evDetail.statusCode).toBe(200);
      const detailParsed = JSON.parse(evDetail.payload) as {
        canonicalized_representation?: Record<string, unknown>;
      };
      const rep = detailParsed.canonicalized_representation ?? {};
      const ctx = rep.qvac_sandbox_baseline_context as { baseline_id?: string } | undefined;
      expect(ctx?.baseline_id).toBe("qvac_local_first_sandbox_baseline");

      await app.close();
    } finally {
      process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevGuard;
      await client.close();
    }
  }, 60_000);

  it("QVAC prepare_only reset clears proofs, events, and failures after ingests; clean replay is singular", async () => {
    const { client, db } = await openPgliteMemory();
    const prevGuard = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(session.statusCode).toBe(201);
      const setCookie = session.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      const sessionCookie = cookieStr!.split(";")[0]!;
      const sessionBody = JSON.parse(session.payload) as { primary_subject_id: string };
      const subjectId = sessionBody.primary_subject_id;

      for (const demo_action of ["clean_proof", "failure_proof"] as const) {
        const res = await app.inject({
          method: "POST",
          url: "/sandbox/reset",
          headers: { cookie: sessionCookie, "content-type": "application/json" },
          payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action },
        });
        expect(res.statusCode).toBe(200);
      }

      const ovBusy = await app.inject({
        method: "GET",
        url: `/subjects/${subjectId}/overview`,
        headers: { cookie: sessionCookie },
      });
      expect(ovBusy.statusCode).toBe(200);
      const busyParsed = JSON.parse(ovBusy.payload) as {
        status_strip: { total_events: number; total_proofs: number; active_failures: number };
        latest_proof_snapshot: { proof_id: string | null };
      };
      expect(busyParsed.status_strip.total_events).toBe(2);
      expect(busyParsed.latest_proof_snapshot.proof_id).toBeTruthy();

      const failBefore = await app.inject({
        method: "GET",
        url: `/subjects/${subjectId}/failures`,
        headers: { cookie: sessionCookie },
      });
      expect(failBefore.statusCode).toBe(200);
      expect((JSON.parse(failBefore.payload) as { items: unknown[] }).items.length).toBeGreaterThan(0);

      const resetPrep = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "prepare_only" },
      });
      expect(resetPrep.statusCode).toBe(200);

      const ovClear = await app.inject({
        method: "GET",
        url: `/subjects/${subjectId}/overview`,
        headers: { cookie: sessionCookie },
      });
      expect(ovClear.statusCode).toBe(200);
      const clearParsed = JSON.parse(ovClear.payload) as {
        status_strip: { total_events: number; total_proofs: number; active_failures: number };
        latest_proof_snapshot: { proof_id: string | null; status: string | null };
      };
      expect(clearParsed.status_strip.total_events).toBe(0);
      expect(clearParsed.status_strip.total_proofs).toBe(0);
      expect(clearParsed.status_strip.active_failures).toBe(0);
      expect(clearParsed.latest_proof_snapshot.proof_id).toBeNull();

      const failAfter = await app.inject({
        method: "GET",
        url: `/subjects/${subjectId}/failures`,
        headers: { cookie: sessionCookie },
      });
      expect(failAfter.statusCode).toBe(200);
      expect((JSON.parse(failAfter.payload) as { items: unknown[] }).items).toHaveLength(0);

      const eventsAfter = await app.inject({
        method: "GET",
        url: `/subjects/${subjectId}/events`,
        headers: { cookie: sessionCookie },
      });
      expect(eventsAfter.statusCode).toBe(200);
      expect((JSON.parse(eventsAfter.payload) as { items: unknown[] }).items).toHaveLength(0);

      const cleanAgain = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "clean_proof" },
      });
      expect(cleanAgain.statusCode).toBe(200);

      const ovOne = await app.inject({
        method: "GET",
        url: `/subjects/${subjectId}/overview`,
        headers: { cookie: sessionCookie },
      });
      expect(ovOne.statusCode).toBe(200);
      const oneParsed = JSON.parse(ovOne.payload) as { status_strip: { total_events: number } };
      expect(oneParsed.status_strip.total_events).toBe(1);

      await app.close();
    } finally {
      process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevGuard;
      await client.close();
    }
  }, 90_000);

  it("QVAC runtime_upgrade increments event_version and preserves event_lineage_id", async () => {
    const { client, db } = await openPgliteMemory();
    const prevGuard = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(session.statusCode).toBe(201);
      const setCookie = session.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      const sessionCookie = cookieStr!.split(";")[0]!;
      const sessionBody = JSON.parse(session.payload) as { primary_subject_id: string };
      const subjectId = sessionBody.primary_subject_id;

      const clean = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "clean_proof" },
      });
      expect(clean.statusCode).toBe(200);
      const cleanPayload = JSON.parse(clean.payload) as { qvac_demo_primary_proof_id?: string };
      expect(cleanPayload.qvac_demo_primary_proof_id).toEqual(expect.any(String));

      const lineagesAfterClean = await app.inject({
        method: "GET",
        url: `/subjects/${subjectId}/lineages`,
        headers: { cookie: sessionCookie },
      });
      expect(lineagesAfterClean.statusCode).toBe(200);
      expect(
        (JSON.parse(lineagesAfterClean.payload) as { items: unknown[] }).items,
      ).toHaveLength(0);

      const afterClean = await db
        .select({
          lineageId: canonicalEvents.eventLineageId,
          version: canonicalEvents.eventVersion,
        })
        .from(canonicalEvents)
        .where(eq(canonicalEvents.subjectId, subjectId))
        .orderBy(asc(canonicalEvents.eventVersion));
      expect(afterClean).toHaveLength(1);
      const lineageId = afterClean[0]!.lineageId;
      expect(afterClean[0]!.version).toBe(1);

      const upgrade = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "runtime_upgrade" },
      });
      expect(upgrade.statusCode).toBe(200);
      const upPayload = JSON.parse(upgrade.payload) as { qvac_demo_primary_proof_id?: string };
      expect(upPayload.qvac_demo_primary_proof_id).toEqual(expect.any(String));

      const proofRes = await app.inject({
        method: "GET",
        url: `/proofs/${upPayload.qvac_demo_primary_proof_id}`,
        headers: { cookie: sessionCookie },
      });
      expect(proofRes.statusCode).toBe(200);
      const proofBody = JSON.parse(proofRes.payload) as {
        product_proof: {
          qvac_demo_action?: string;
          qvac_scenario_label?: string;
          proof_summary?: string;
          proof_status?: string;
          failure_locator?: unknown;
          event_lineage_id?: string;
          event_version?: number;
          qvac_previous_event_version?: number;
          angles?: Array<{ status: string }>;
        };
      };
      expect(proofBody.product_proof.qvac_demo_action).toBe("runtime_upgrade");
      expect(proofBody.product_proof.qvac_scenario_label).toBe("Runtime Upgrade");
      expect(proofBody.product_proof.proof_summary).toMatch(/QVAC runtime upgraded/i);
      expect(proofBody.product_proof.proof_summary).not.toMatch(/Service action satisfied/i);
      expect(proofBody.product_proof.proof_status).toBe("verified");
      expect(proofBody.product_proof.failure_locator).toBeNull();
      expect(proofBody.product_proof.event_version).toBe(2);
      expect(proofBody.product_proof.qvac_previous_event_version).toBe(1);
      expect(proofBody.product_proof.event_lineage_id).toBe(lineageId);
      const angles = proofBody.product_proof.angles ?? [];
      expect(angles).toHaveLength(7);
      expect(angles.every((a) => a.status === "pass")).toBe(true);

      const listRes = await app.inject({
        method: "GET",
        url: `/subjects/${subjectId}/proofs?limit=20&offset=0`,
        headers: { cookie: sessionCookie },
      });
      expect(listRes.statusCode).toBe(200);
      const listBody = JSON.parse(listRes.payload) as {
        items: Array<{ proof_list_summary?: { qvac_scenario_label?: string; proof_summary?: string } }>;
      };
      const labels = listBody.items.map((i) => i.proof_list_summary?.qvac_scenario_label).filter(Boolean);
      expect(labels).toEqual(expect.arrayContaining(["Clean Local Inference", "Runtime Upgrade"]));

      const afterUp = await db
        .select({
          lineageId: canonicalEvents.eventLineageId,
          version: canonicalEvents.eventVersion,
        })
        .from(canonicalEvents)
        .where(eq(canonicalEvents.subjectId, subjectId))
        .orderBy(asc(canonicalEvents.eventVersion));
      expect(afterUp).toHaveLength(2);
      expect(afterUp[0]!.lineageId).toBe(lineageId);
      expect(afterUp[1]!.lineageId).toBe(lineageId);
      expect(afterUp[1]!.version).toBe(2);

      const lineagesAfterUpgrade = await app.inject({
        method: "GET",
        url: `/subjects/${subjectId}/lineages`,
        headers: { cookie: sessionCookie },
      });
      expect(lineagesAfterUpgrade.statusCode).toBe(200);
      const lineageListBody = JSON.parse(lineagesAfterUpgrade.payload) as {
        items: Array<{ lineage_id: string; version_count: number }>;
      };
      expect(lineageListBody.items).toHaveLength(1);
      expect(lineageListBody.items[0]!.lineage_id).toBe(lineageId);
      expect(lineageListBody.items[0]!.version_count).toBe(2);
      expect(lineageListBody.items.every((row) => row.version_count >= 2)).toBe(true);

      const eventsRes = await app.inject({
        method: "GET",
        url: `/subjects/${subjectId}/events`,
        headers: { cookie: sessionCookie },
      });
      expect(eventsRes.statusCode).toBe(200);
      expect((JSON.parse(eventsRes.payload) as { items: unknown[] }).items).toHaveLength(2);

      await app.close();
    } finally {
      process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevGuard;
      await client.close();
    }
  }, 60_000);

  it("QVAC runtime_upgrade auto-seeds clean proof when no prior canonical event exists", async () => {
    const { client, db } = await openPgliteMemory();
    const prevGuard = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(session.statusCode).toBe(201);
      const setCookie = session.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      const sessionCookie = cookieStr!.split(";")[0]!;
      const sessionBody = JSON.parse(session.payload) as { primary_subject_id: string };
      const subjectId = sessionBody.primary_subject_id;

      const prepare = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "prepare_only" },
      });
      expect(prepare.statusCode).toBe(200);

      const empty = await db
        .select({ n: count() })
        .from(canonicalEvents)
        .where(eq(canonicalEvents.subjectId, subjectId));
      expect(Number(empty[0]?.n ?? 0)).toBe(0);

      const upgrade = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "runtime_upgrade" },
      });
      expect(upgrade.statusCode).toBe(200);

      const rows = await db
        .select({
          lineageId: canonicalEvents.eventLineageId,
          version: canonicalEvents.eventVersion,
        })
        .from(canonicalEvents)
        .where(eq(canonicalEvents.subjectId, subjectId))
        .orderBy(asc(canonicalEvents.eventVersion));
      expect(rows).toHaveLength(2);
      expect(rows[0]!.lineageId).toBe(rows[1]!.lineageId);
      expect(rows[0]!.version).toBe(1);
      expect(rows[1]!.version).toBe(2);

      await app.close();
    } finally {
      process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevGuard;
      await client.close();
    }
  }, 60_000);

  it("POST /sandbox/reset without session returns 401 UNAUTHORIZED (not INVALID_BODY)", async () => {
    const { client, db } = await openPgliteMemory();
    const prevGuard = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    try {
      const app = buildServer(db);
      const res = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "clean_proof" },
      });
      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.payload) as { error?: { code?: string; message?: string } };
      expect(body.error?.code).toBe("UNAUTHORIZED");
      expect(body.error?.message ?? "").toMatch(/aproof_session|session/i);
      await app.close();
    } finally {
      process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevGuard;
      await client.close();
    }
  });

  it("POST /sandbox/reset returns INVALID_BODY for unknown demo_action on QVAC template", async () => {
    const { client, db } = await openPgliteMemory();
    const prevGuard = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(session.statusCode).toBe(201);
      const setCookie = session.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      const sessionCookie = cookieStr!.split(";")[0]!;
      const bad = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "not_a_real_action" },
      });
      expect(bad.statusCode).toBe(400);
      const body = JSON.parse(bad.payload) as { error?: { code?: string } };
      expect(body.error?.code).toBe("INVALID_BODY");
      await app.close();
    } finally {
      process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevGuard;
      await client.close();
    }
  });

  it("POST /sandbox/reset rejects demo_rail on qvac_sandbox_demo (400)", async () => {
    const { client, db } = await openPgliteMemory();
    const prevGuard = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(session.statusCode).toBe(201);
      const setCookie = session.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      const sessionCookie = cookieStr!.split(";")[0]!;
      const res = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: {
          template: QVAC_SANDBOX_TEMPLATE,
          demo_action: "clean_proof",
          demo_rail: "model",
        },
      });
      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.payload) as { error?: { message?: string } };
      expect(body.error?.message ?? "").toMatch(/does not accept demo_rail/i);
      await app.close();
    } finally {
      process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevGuard;
      await client.close();
    }
  });

  it('POST /sandbox/reset rejects demo_action "failure_proof" on demo_all_rails; "failure" with demo_rail still works', async () => {
    const { client, db } = await openPgliteMemory();
    const prevGuard = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: "demo_all_rails" },
      });
      expect(session.statusCode).toBe(201);
      const setCookie = session.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      const sessionCookie = cookieStr!.split(";")[0]!;
      const badWire = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: "demo_all_rails", demo_rail: "model", demo_action: "failure_proof" },
      });
      expect(badWire.statusCode).toBe(400);
      const badBody = JSON.parse(badWire.payload) as { error?: { message?: string } };
      expect(badBody.error?.message ?? "").toMatch(/failure_proof.*qvac_sandbox_demo/i);

      const ok = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: "demo_all_rails", demo_rail: "model", demo_action: "failure" },
      });
      expect(ok.statusCode).toBe(200);
      await app.close();
    } finally {
      process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevGuard;
      await client.close();
    }
  });

  it("QVAC clean_proof returns structured QVAC_SANDBOX_RESET_FAILED when runSandboxScenario throws QvacResetError", async () => {
    const { client, db } = await openPgliteMemory();
    const prevGuard = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    const spy = vi.spyOn(sandboxScenarioRunner, "runSandboxScenario").mockRejectedValue(
      new sandboxScenarioRunner.QvacResetError("process_event", "injected failure"),
    );
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(session.statusCode).toBe(201);
      const setCookie = session.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      const sessionCookie = cookieStr!.split(";")[0]!;
      const res = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "clean_proof" },
      });
      expect(res.statusCode).toBe(500);
      const body = JSON.parse(res.payload) as {
        ok?: boolean;
        error?: { code?: string; stage?: string; demo_action?: string; template?: string };
      };
      expect(body.error?.code).toBe("QVAC_SANDBOX_RESET_FAILED");
      expect(body.error?.stage).toBe("process_event");
      expect(body.error?.demo_action).toBe("clean_proof");
      expect(body.error?.template).toBe(QVAC_SANDBOX_TEMPLATE);
      await app.close();
    } finally {
      spy.mockRestore();
      process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevGuard;
      await client.close();
    }
  });

  it("QVAC clean_proof still returns 200 when sandbox anchor coordinator throws", async () => {
    const { client, db } = await openPgliteMemory();
    const prevGuard = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    const spy = vi.spyOn(sandboxAnchorSer, "runSandboxAnchorCoordinatorSerialized").mockRejectedValue(
      new Error("anchor simulated failure"),
    );
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(session.statusCode).toBe(201);
      const setCookie = session.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      const sessionCookie = cookieStr!.split(";")[0]!;
      const sessionBody = JSON.parse(session.payload) as { primary_subject_id: string };
      const res = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "clean_proof" },
      });
      expect(res.statusCode).toBe(200);
      const events = await db
        .select({ id: canonicalEvents.eventId })
        .from(canonicalEvents)
        .where(eq(canonicalEvents.subjectId, sessionBody.primary_subject_id));
      expect(events.length).toBeGreaterThan(0);
      await app.close();
    } finally {
      spy.mockRestore();
      process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevGuard;
      await client.close();
    }
  });

  it("QVAC clean then failure then runtime_upgrade stacks three canonical events (upgrade uses clean lineage)", async () => {
    const { client, db } = await openPgliteMemory();
    const prevGuard = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(session.statusCode).toBe(201);
      const setCookie = session.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      const sessionCookie = cookieStr!.split(";")[0]!;
      const sessionBody = JSON.parse(session.payload) as { primary_subject_id: string };
      const subjectId = sessionBody.primary_subject_id;

      for (const demo_action of ["clean_proof", "failure_proof", "runtime_upgrade"] as const) {
        const res = await app.inject({
          method: "POST",
          url: "/sandbox/reset",
          headers: { cookie: sessionCookie, "content-type": "application/json" },
          payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action },
        });
        expect(res.statusCode).toBe(200);
      }

      const rows = await db
        .select({
          lineageId: canonicalEvents.eventLineageId,
          version: canonicalEvents.eventVersion,
        })
        .from(canonicalEvents)
        .where(eq(canonicalEvents.subjectId, subjectId))
        .orderBy(asc(canonicalEvents.occurredAt));
      expect(rows).toHaveLength(3);
      const byLineage = new Map<string, number[]>();
      for (const r of rows) {
        if (!byLineage.has(r.lineageId)) byLineage.set(r.lineageId, []);
        byLineage.get(r.lineageId)!.push(r.version);
      }
      const lineageVers = [...byLineage.values()].map((v) => [...v].sort((a, b) => a - b));
      expect(lineageVers.some((v) => v[0] === 1 && v[1] === 2)).toBe(true);
      expect(lineageVers.some((v) => v.length === 1 && v[0] === 1)).toBe(true);

      const eventsHttp = await app.inject({
        method: "GET",
        url: `/subjects/${subjectId}/events`,
        headers: { cookie: sessionCookie },
      });
      expect(eventsHttp.statusCode).toBe(200);
      expect((JSON.parse(eventsHttp.payload) as { items: unknown[] }).items).toHaveLength(3);

      const lineagesHttp = await app.inject({
        method: "GET",
        url: `/subjects/${subjectId}/lineages`,
        headers: { cookie: sessionCookie },
      });
      expect(lineagesHttp.statusCode).toBe(200);
      const lineageItems = (JSON.parse(lineagesHttp.payload) as { items: Array<{ version_count: number }> }).items;
      expect(lineageItems).toHaveLength(1);
      expect(lineageItems[0]!.version_count).toBe(2);

      const proofsHttp = await app.inject({
        method: "GET",
        url: `/subjects/${subjectId}/proofs?limit=100&offset=0`,
        headers: { cookie: sessionCookie },
      });
      expect(proofsHttp.statusCode).toBe(200);
      const proofBody = JSON.parse(proofsHttp.payload) as {
        items: Array<{
          proof_list_summary?: { proof_id?: string | null; qvac_demo_action?: string | null; lineage_id?: string | null };
          product_proof?: { proof_id?: string | null; qvac_demo_action?: string | null; event_lineage_id?: string | null };
        }>;
      };
      // Proof list endpoint must show ALL three proofs; UI must never need to infer/merge versions.
      expect(proofBody.items).toHaveLength(3);
      const proofIds = proofBody.items.map((i) => i.proof_list_summary?.proof_id ?? i.product_proof?.proof_id).filter(Boolean);
      expect(new Set(proofIds).size).toBe(3);

      await app.close();
    } finally {
      process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevGuard;
      await client.close();
    }
  }, 90_000);

  it("QVAC GET /subjects/:id/lineages omits single-version rows after clean_proof or failure_proof only", async () => {
    const { client, db } = await openPgliteMemory();
    const prevGuard = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(session.statusCode).toBe(201);
      const setCookie = session.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      const sessionCookie = cookieStr!.split(";")[0]!;
      const sessionBody = JSON.parse(session.payload) as { primary_subject_id: string };
      const subjectId = sessionBody.primary_subject_id;

      for (const demo_action of ["clean_proof", "failure_proof"] as const) {
        const reset = await app.inject({
          method: "POST",
          url: "/sandbox/reset",
          headers: { cookie: sessionCookie, "content-type": "application/json" },
          payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action },
        });
        expect(reset.statusCode).toBe(200);

        const lineagesRes = await app.inject({
          method: "GET",
          url: `/subjects/${subjectId}/lineages`,
          headers: { cookie: sessionCookie },
        });
        expect(lineagesRes.statusCode).toBe(200);
        expect((JSON.parse(lineagesRes.payload) as { items: unknown[] }).items).toHaveLength(0);

        const eventsRes = await app.inject({
          method: "GET",
          url: `/subjects/${subjectId}/events`,
          headers: { cookie: sessionCookie },
        });
        expect(eventsRes.statusCode).toBe(200);
        expect((JSON.parse(eventsRes.payload) as { items: unknown[] }).items.length).toBeGreaterThanOrEqual(1);
      }

      await app.close();
    } finally {
      process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevGuard;
      await client.close();
    }
  }, 90_000);

  it("QVAC sign-out clears generated sandbox pipeline state", async () => {
    const { client, db } = await openPgliteMemory();
    const prevGuard = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(session.statusCode).toBe(201);
      const setCookie = session.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      const sessionCookie = cookieStr!.split(";")[0]!;
      const sessionBody = JSON.parse(session.payload) as { organization_id: string; environment_id: string };

      const ingest = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "clean_proof" },
      });
      expect(ingest.statusCode).toBe(200);

      let n = await db
        .select({ n: count() })
        .from(canonicalEvents)
        .where(
          and(
            eq(canonicalEvents.organizationId, sessionBody.organization_id),
            eq(canonicalEvents.environmentId, sessionBody.environment_id),
          ),
        );
      expect(Number(n[0]?.n ?? 0)).toBeGreaterThan(0);

      const out = await app.inject({
        method: "POST",
        url: "/auth/sign-out",
        headers: { cookie: sessionCookie },
      });
      expect(out.statusCode).toBe(200);

      n = await db
        .select({ n: count() })
        .from(canonicalEvents)
        .where(
          and(
            eq(canonicalEvents.organizationId, sessionBody.organization_id),
            eq(canonicalEvents.environmentId, sessionBody.environment_id),
          ),
        );
      expect(Number(n[0]?.n ?? 0)).toBe(0);

      await app.close();
    } finally {
      process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevGuard;
      await client.close();
    }
  }, 60_000);

  it("QVAC anchor batch items exist per proof until prepare_only clears them", async () => {
    const { client, db } = await openPgliteMemory();
    const prevGuard = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;
    process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";
    try {
      const app = buildServer(db);
      const session = await app.inject({
        method: "POST",
        url: "/sandbox/session",
        payload: { template: QVAC_SANDBOX_TEMPLATE },
      });
      expect(session.statusCode).toBe(201);
      const setCookie = session.headers["set-cookie"];
      const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      const sessionCookie = cookieStr!.split(";")[0]!;
      const sessionBody = JSON.parse(session.payload) as { primary_subject_id: string };
      const subjectId = sessionBody.primary_subject_id;

      for (const demo_action of ["clean_proof", "clean_proof"] as const) {
        const res = await app.inject({
          method: "POST",
          url: "/sandbox/reset",
          headers: { cookie: sessionCookie, "content-type": "application/json" },
          payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action },
        });
        expect(res.statusCode).toBe(200);
      }

      const proofIds = await db
        .select({ proofId: proofUnits.proofId })
        .from(proofUnits)
        .where(eq(proofUnits.subjectId, subjectId));
      const ids = proofIds.map((p) => p.proofId);
      expect(ids.length).toBeGreaterThanOrEqual(2);
      const itemsBefore = await db
        .select({ proofId: anchorBatchItems.proofId })
        .from(anchorBatchItems)
        .where(inArray(anchorBatchItems.proofId, ids));
      expect(itemsBefore.length).toBeGreaterThanOrEqual(2);

      const resetPrep = await app.inject({
        method: "POST",
        url: "/sandbox/reset",
        headers: { cookie: sessionCookie, "content-type": "application/json" },
        payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "prepare_only" },
      });
      expect(resetPrep.statusCode).toBe(200);

      const itemsAfter = await db
        .select({ proofId: anchorBatchItems.proofId })
        .from(anchorBatchItems)
        .where(inArray(anchorBatchItems.proofId, ids));
      expect(itemsAfter).toHaveLength(0);

      await app.close();
    } finally {
      process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevGuard;
      await client.close();
    }
  }, 90_000);

  it("runSandboxScenario full QVAC bundle still runs runtime upgrade lineage (internal)", async () => {
    const { client, db } = await openPgliteMemory();
    try {
      const email = `qvac-internal-${randomUUID()}@aproof.test`;
      const su = await signUp(db, {
        email,
        password: "qvac_internal_pw_123456",
        organization_name: "QVAC Internal Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const bootstrap = await runSandboxScenario(db, {
        organizationId: su.organization_id,
        environmentId: su.environment_id,
        template: QVAC_SANDBOX_TEMPLATE,
      });
      const lineageRows = await db
        .select({
          version: canonicalEvents.eventVersion,
          lineageId: canonicalEvents.eventLineageId,
        })
        .from(canonicalEvents)
        .where(eq(canonicalEvents.subjectId, bootstrap.primary_subject_id))
        .orderBy(asc(canonicalEvents.eventVersion));
      expect(lineageRows.map((r) => r.version)).toEqual([1, 2, 3]);
      const lid = lineageRows[0]!.lineageId;
      expect(lineageRows.every((r) => r.lineageId === lid)).toBe(true);
    } finally {
      await client.close();
    }
  }, 60_000);
});
