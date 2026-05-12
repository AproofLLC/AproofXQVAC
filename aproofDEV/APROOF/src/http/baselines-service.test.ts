import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { openPgliteMemory } from "../db/pglite.js";
import { baselines, environments, organizations, subjects } from "../db/schema/index.js";
import { QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY } from "../qvac/qvac-sandbox-constants.js";
import { listBaselinesForSubject } from "./baselines-service.js";

describe("baselines-service contract", () => {
  it("listBaselinesForSubject uses null last_updated when no baseline row exists for an angle", async () => {
    const { client, db } = await openPgliteMemory();
    try {
      const orgId = randomUUID();
      const envId = randomUUID();
      const subjectId = randomUUID();
      await db.insert(organizations).values({ id: orgId, name: "t-org" });
      await db.insert(environments).values({ id: envId, organizationId: orgId, name: "t-env" });
      await db.insert(subjects).values({
        id: subjectId,
        organizationId: orgId,
        environmentId: envId,
        railType: "model",
      });
      await db.insert(baselines).values({
        organizationId: orgId,
        environmentId: envId,
        subjectId,
        angle: "policy_integrity",
        version: 1,
        definition: {},
        effectiveFrom: new Date(),
      });

      const rows = await listBaselinesForSubject(db, {
        subjectId,
        organizationId: orgId,
        environmentId: envId,
      });
      const policy = rows.baselines.find((r) => r.angle === "policy_integrity");
      const missing = rows.baselines.find((r) => r.angle === "deterministic_integrity");
      expect(policy?.last_updated).toMatch(/\d{4}-\d{2}-\d{2}T/);
      expect(missing?.last_updated).toBeNull();
      expect(missing?.baseline_summary).toBe("No baseline row (repair by saving from UI)");
      expect(missing?.enabled).toBe(true);
    } finally {
      await client.close();
    }
  });

  it(
    "listBaselinesForSubject returns hardwired QVAC sandbox baseline when external_key is qvac_local_ai_runtime",
    async () => {
    const { client, db } = await openPgliteMemory();
    try {
      const orgId = randomUUID();
      const envId = randomUUID();
      const subjectId = randomUUID();
      await db.insert(organizations).values({ id: orgId, name: "t-org" });
      await db.insert(environments).values({ id: envId, organizationId: orgId, name: "t-env" });
      await db.insert(subjects).values({
        id: subjectId,
        organizationId: orgId,
        environmentId: envId,
        railType: "service",
        externalKey: QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY,
      });

      const result = await listBaselinesForSubject(db, {
        subjectId,
        organizationId: orgId,
        environmentId: envId,
      });
      expect(result.qvac_sandbox_baseline?.baseline_id).toBe("qvac_local_first_sandbox_baseline");
      expect(result.qvac_sandbox_baseline?.enforcement_mode).toBe("hardwired_demo");
      expect(result.qvac_sandbox_baseline?.subject_external_key).toBe(QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY);
      expect(result.qvac_sandbox_baseline?.environment).toBe("sandbox");
      const envAngles = result.qvac_sandbox_baseline?.angles;
      expect(envAngles).toBeDefined();
      const angleKeys = [
        "policy_integrity",
        "identity_access_integrity",
        "operational_integrity",
        "model_identity_integrity",
        "retrieval_integrity",
        "deterministic_integrity",
        "cross_system_integrity",
      ];
      for (const k of angleKeys) {
        expect(envAngles && k in envAngles).toBe(true);
      }
      expect(result.baselines).toHaveLength(7);
      expect(result.baselines.filter((r) => r.required).length).toBe(7);
      expect(result.baselines.some((r) => r.required === false)).toBe(false);
      for (const row of result.baselines) {
        const metaDef = row.metadata.qvac_angle_definition as Record<string, unknown> | undefined;
        expect(metaDef, row.angle).toBeDefined();
        const envSpec = envAngles?.[row.angle as keyof typeof envAngles];
        expect(JSON.stringify(metaDef)).toBe(JSON.stringify(envSpec));
      }
      const pol = result.baselines.find((r) => r.angle === "policy_integrity");
      const def = pol?.metadata.qvac_angle_definition as { required_tags?: string[] };
      expect(def?.required_tags).toEqual(expect.arrayContaining(["qvac_sovereignty_ok", "qvac_local_first"]));
    } finally {
      await client.close();
    }
    },
    30_000,
  );
});
