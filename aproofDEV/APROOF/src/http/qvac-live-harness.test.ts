import { and, asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { Db } from "../db/client.js";
import { canonicalEvents, proofUnits } from "../db/schema/index.js";
import { openPgliteMemory } from "../db/pglite.js";
import { buildServer } from "./server.js";
import { QVAC_SANDBOX_TEMPLATE } from "./sandbox-scenario-runner.js";
import { QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY } from "../qvac/qvac-sandbox-constants.js";

async function aggregateStatusForVersion(
  db: Db,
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
  if (!event?.eventId) return "unverifiable";
  const units = await db
    .select({ status: proofUnits.status })
    .from(proofUnits)
    .where(eq(proofUnits.eventId, event.eventId));
  if (units.some((u) => u.status === "violated")) return "violated";
  if (units.some((u) => u.status === "flagged")) return "flagged";
  if (units.some((u) => u.status === "conformant")) return "conformant";
  return "unverifiable";
}

describe("QVAC live harness (integration)", () => {
  const prevDemo = process.env.APROOF_QVAC_DEMO_MODE;
  const prevReq = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO;

  it(
    "full sandbox + harness status + clean / failure / reset cycle (local QVAC mode)",
    async () => {
      process.env.APROOF_QVAC_DEMO_MODE = "local";
      process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = "0";

      const { client, db } = await openPgliteMemory();
      try {
        const app = buildServer(db);

        const session = await app.inject({
          method: "POST",
          url: "/sandbox/session",
          payload: { template: QVAC_SANDBOX_TEMPLATE, organization_name: "Harness Org" },
        });
        expect(session.statusCode).toBe(201);
        const setCookie = session.headers["set-cookie"];
        const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
        const sessionCookie = cookieStr!.split(";")[0]!;

        const sessionBody = JSON.parse(session.payload) as {
          primary_subject_id: string;
          template?: string;
          organization_id: string;
          environment_id: string;
        };
        expect(sessionBody.template).toBe(QVAC_SANDBOX_TEMPLATE);
        expect(sessionBody.primary_subject_id).toBeTruthy();

        const subsRes = await app.inject({
          method: "GET",
          url: "/subjects",
          headers: { cookie: sessionCookie },
        });
        expect(subsRes.statusCode).toBe(200);
        const subsBody = JSON.parse(subsRes.payload) as {
          items: Array<{ external_key: string | null }>;
        };
        expect(subsBody.items.some((s) => s.external_key === QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY)).toBe(
          true,
        );

        const harnessRes = await app.inject({
          method: "GET",
          url: "/qvac/harness/status",
          headers: { cookie: sessionCookie },
        });
        expect(harnessRes.statusCode).toBe(200);
        const harness = JSON.parse(harnessRes.payload) as {
          ok: boolean;
          qvac: { template: string; all_seven_angles_present: boolean; baseline_id: string };
          session: { current_request_has_session: boolean };
        };
        expect(harness.session.current_request_has_session).toBe(true);
        expect(harness.qvac.template).toBe(QVAC_SANDBOX_TEMPLATE);
        expect(harness.qvac.baseline_id).toBe("qvac_local_first_sandbox_baseline");
        expect(harness.qvac.all_seven_angles_present).toBe(true);

        const subjectId = sessionBody.primary_subject_id;

        const prep1 = await app.inject({
          method: "POST",
          url: "/sandbox/reset",
          headers: { cookie: sessionCookie, "content-type": "application/json" },
          payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "prepare_only" },
        });
        expect(prep1.statusCode).toBe(200);

        const ov0 = await app.inject({
          method: "GET",
          url: `/subjects/${subjectId}/overview`,
          headers: { cookie: sessionCookie },
        });
        expect(ov0.statusCode).toBe(200);
        const ov0b = JSON.parse(ov0.payload) as {
          status_strip: { total_events: number; total_proofs: number; active_failures: number };
        };
        expect(ov0b.status_strip.total_events).toBe(0);
        expect(ov0b.status_strip.total_proofs).toBe(0);
        expect(ov0b.status_strip.active_failures).toBe(0);

        const clean = await app.inject({
          method: "POST",
          url: "/sandbox/reset",
          headers: { cookie: sessionCookie, "content-type": "application/json" },
          payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "clean_proof" },
        });
        expect(clean.statusCode).toBe(200);

        const evRows = await db
          .select({ version: canonicalEvents.eventVersion })
          .from(canonicalEvents)
          .where(eq(canonicalEvents.subjectId, subjectId))
          .orderBy(asc(canonicalEvents.eventVersion));
        expect(evRows.length).toBe(1);

        await expect(
          aggregateStatusForVersion(db, { subjectId, version: 1 }),
        ).resolves.toBe("conformant");

        const ovClean = await app.inject({
          method: "GET",
          url: `/subjects/${subjectId}/overview`,
          headers: { cookie: sessionCookie },
        });
        expect(ovClean.statusCode).toBe(200);
        const ovCleanB = JSON.parse(ovClean.payload) as {
          latest_proof_snapshot: { proof_id: string | null; status: string | null };
        };
        expect(ovCleanB.latest_proof_snapshot.proof_id).toBeTruthy();
        expect(ovCleanB.latest_proof_snapshot.status).toBe("conformant");

        const ver = await app.inject({
          method: "GET",
          url: `/proofs/${ovCleanB.latest_proof_snapshot.proof_id}/verification`,
          headers: { cookie: sessionCookie },
        });
        expect(ver.statusCode).toBe(200);
        const verBody = JSON.parse(ver.payload) as { verification_status: string };
        expect(["valid", "not_anchored", "local_valid"]).toContain(verBody.verification_status);

        const baselinesRes = await app.inject({
          method: "GET",
          url: `/subjects/${subjectId}/baselines`,
          headers: { cookie: sessionCookie },
        });
        expect(baselinesRes.statusCode).toBe(200);
        const baselinesBody = JSON.parse(baselinesRes.payload) as { baselines: unknown[] };
        expect(baselinesBody.baselines.length).toBeGreaterThanOrEqual(7);

        const prep2 = await app.inject({
          method: "POST",
          url: "/sandbox/reset",
          headers: { cookie: sessionCookie, "content-type": "application/json" },
          payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "prepare_only" },
        });
        expect(prep2.statusCode).toBe(200);

        const ovClr = await app.inject({
          method: "GET",
          url: `/subjects/${subjectId}/overview`,
          headers: { cookie: sessionCookie },
        });
        const ovClrb = JSON.parse(ovClr.payload) as {
          status_strip: { total_events: number; total_proofs: number; active_failures: number };
        };
        expect(ovClrb.status_strip.total_events).toBe(0);
        expect(ovClrb.status_strip.total_proofs).toBe(0);
        expect(ovClrb.status_strip.active_failures).toBe(0);

        const fail = await app.inject({
          method: "POST",
          url: "/sandbox/reset",
          headers: { cookie: sessionCookie, "content-type": "application/json" },
          payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "failure_proof" },
        });
        expect(fail.statusCode).toBe(200);

        const evAfterFail = await db
          .select({ version: canonicalEvents.eventVersion })
          .from(canonicalEvents)
          .where(eq(canonicalEvents.subjectId, subjectId))
          .orderBy(asc(canonicalEvents.eventVersion));
        expect(evAfterFail.length).toBe(1);

        const failuresRes = await app.inject({
          method: "GET",
          url: `/subjects/${subjectId}/failures`,
          headers: { cookie: sessionCookie },
        });
        expect(failuresRes.statusCode).toBe(200);
        const failuresBody = JSON.parse(failuresRes.payload) as {
          items: Array<{ failure_id: string }>;
        };
        expect(failuresBody.items.length).toBeGreaterThanOrEqual(1);

        let sovereigntyOk = false;
        for (const f of failuresBody.items) {
          const fdRes = await app.inject({
            method: "GET",
            url: `/failures/${f.failure_id}`,
            headers: { cookie: sessionCookie },
          });
          const fd = JSON.parse(fdRes.payload) as { failure_overview?: { detail?: string } };
          if (fd.failure_overview?.detail?.includes("QVAC local-first sovereignty violation detected")) {
            sovereigntyOk = true;
            break;
          }
        }
        expect(sovereigntyOk).toBe(true);

        const ovFail = await app.inject({
          method: "GET",
          url: `/subjects/${subjectId}/overview`,
          headers: { cookie: sessionCookie },
        });
        expect(ovFail.statusCode).toBe(200);
        const ovFailB = JSON.parse(ovFail.payload) as {
          latest_proof_snapshot: { proof_id: string | null; status: string | null };
        };
        expect(ovFailB.latest_proof_snapshot.proof_id).toBeTruthy();
        expect(ovFailB.latest_proof_snapshot.status === "violated" || ovFailB.latest_proof_snapshot.status === "flagged").toBe(
          true,
        );

        const prep3 = await app.inject({
          method: "POST",
          url: "/sandbox/reset",
          headers: { cookie: sessionCookie, "content-type": "application/json" },
          payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "prepare_only" },
        });
        expect(prep3.statusCode).toBe(200);

        const ovFinal = await app.inject({
          method: "GET",
          url: `/subjects/${subjectId}/overview`,
          headers: { cookie: sessionCookie },
        });
        const ovFinalB = JSON.parse(ovFinal.payload) as {
          status_strip: { total_events: number; total_proofs: number; active_failures: number };
        };
        expect(ovFinalB.status_strip.total_events).toBe(0);
        expect(ovFinalB.status_strip.total_proofs).toBe(0);
        expect(ovFinalB.status_strip.active_failures).toBe(0);

        await app.close();
      } finally {
        process.env.APROOF_QVAC_DEMO_MODE = prevDemo;
        process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = prevReq;
        await client.close();
      }
    },
    120_000,
  );
});
