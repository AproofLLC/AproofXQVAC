import { randomUUID } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { canonicalEvents } from "../db/schema/index.js";
import { openPgliteMemory } from "../db/pglite.js";
import { reconstructEventProofEnvelope } from "../http/reconstruct-proof-read.js";
import { signUp } from "../http/auth-session.js";
import {
  QVAC_SANDBOX_TEMPLATE,
  qvacSandboxSubjectInternalId,
  runSandboxScenario,
} from "../http/sandbox-scenario-runner.js";
import { QVAC_SANDBOX_BASELINE } from "./qvac-sandbox-baseline.js";

describe("QVAC proof ↔ hardwired baseline consistency", () => {
  it("clean QVAC proof never uses PASS_WITHOUT_BASELINE or generic missing-baseline messaging", async () => {
    const { client, db } = await openPgliteMemory();
    try {
      const email = `qvac-pb-${randomUUID()}@aproof.test`;
      const su = await signUp(db, {
        email,
        password: "qvac_baseline_pw_123456",
        organization_name: "QVAC Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;

      await runSandboxScenario(db, {
        organizationId: orgId,
        environmentId: envId,
        template: QVAC_SANDBOX_TEMPLATE,
        qvac_demo_action: "clean_proof",
      });

      const subjectId = qvacSandboxSubjectInternalId(envId);
      const [ce] = await db
        .select({ eventId: canonicalEvents.eventId })
        .from(canonicalEvents)
        .where(eq(canonicalEvents.subjectId, subjectId))
        .orderBy(desc(canonicalEvents.occurredAt))
        .limit(1);
      expect(ce?.eventId).toBeDefined();

      const recon = await reconstructEventProofEnvelope(db, {
        eventId: ce!.eventId,
        organizationId: orgId,
        environmentId: envId,
      });
      expect(recon && "ok" in recon && recon.ok).toBe(true);
      const pp = (recon as { ok: true; envelope: { product_proof: Record<string, unknown> } }).envelope
        .product_proof;
      const angles = pp.angles as Array<Record<string, unknown>>;

      expect(angles).toHaveLength(7);
      for (const a of angles) {
        expect(a.reason_code).not.toBe("PASS_WITHOUT_BASELINE");
        const summary = String(a.summary ?? "");
        expect(summary.toLowerCase()).not.toContain("baseline source missing");
        expect(summary.toLowerCase()).not.toContain("synthetic baseline context");
        expect(summary.toLowerCase()).not.toContain("governance completeness is limited");
        const meta = a.metadata as Record<string, unknown> | undefined;
        expect(meta?.qvac_hardwired_baseline).toBe(true);
        expect(meta?.baseline_id).toBe(QVAC_SANDBOX_BASELINE.baseline_id);
        expect(meta?.baseline_mode).toBe("hardwired_demo");
        expect(meta?.baseline_source).toBe("qvac_hardwired");
        expect(a.baseline_source).toBe("qvac_hardwired");
        expect(a.baseline_present).toBe(true);
        expect(a.baseline_status).toBe("present");
        expect(a.reason_code).toBe("OK");
        expect(a.status).toBe("pass");
      }
    } finally {
      await client.close();
    }
  }, 60_000);

  it("failure QVAC proof still references hardwired baseline_id and lists violated fields in summary", async () => {
    const { client, db } = await openPgliteMemory();
    try {
      const email = `qvac-pb-fail-${randomUUID()}@aproof.test`;
      const su = await signUp(db, {
        email,
        password: "qvac_baseline_pw_123456",
        organization_name: "QVAC Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;

      await runSandboxScenario(db, {
        organizationId: orgId,
        environmentId: envId,
        template: QVAC_SANDBOX_TEMPLATE,
        qvac_demo_action: "failure",
      });

      const subjectId = qvacSandboxSubjectInternalId(envId);
      const [ce] = await db
        .select({ eventId: canonicalEvents.eventId })
        .from(canonicalEvents)
        .where(eq(canonicalEvents.subjectId, subjectId))
        .orderBy(desc(canonicalEvents.occurredAt))
        .limit(1);
      expect(ce?.eventId).toBeDefined();

      const recon = await reconstructEventProofEnvelope(db, {
        eventId: ce!.eventId,
        organizationId: orgId,
        environmentId: envId,
      });
      expect(recon && "ok" in recon && recon.ok).toBe(true);
      const pp = (recon as { ok: true; envelope: { product_proof: Record<string, unknown> } }).envelope
        .product_proof;
      const angles = pp.angles as Array<Record<string, unknown>>;
      const failed = angles.filter((a) => a.status === "fail");
      expect(failed.length).toBeGreaterThan(0);
      for (const a of angles) {
        expect(a.reason_code).not.toBe("PASS_WITHOUT_BASELINE");
        const summary = String(a.summary ?? "").toLowerCase();
        expect(summary).not.toContain("baseline source missing");
        const meta = a.metadata as Record<string, unknown> | undefined;
        expect(meta?.baseline_id).toBe(QVAC_SANDBOX_BASELINE.baseline_id);
        expect(meta?.qvac_hardwired_baseline).toBe(true);
      }
      const policy = angles.find((x) => x.angle === "policy_integrity");
      expect(policy?.status).toBe("fail");
      expect(String(policy?.summary ?? "")).toMatch(/violated fields|sovereignty/i);
    } finally {
      await client.close();
    }
  }, 60_000);
});
