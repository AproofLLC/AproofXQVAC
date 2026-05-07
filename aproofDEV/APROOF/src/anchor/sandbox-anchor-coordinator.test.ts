import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { Keypair } from "@solana/web3.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { asc, count, eq } from "drizzle-orm";

vi.mock("./solana-devnet-anchor.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./solana-devnet-anchor.js")>();
  return {
    ...actual,
    submitSolanaDevnetMemo: vi.fn(),
  };
});

import { openPgliteMemory } from "../db/pglite.js";
import { anchorBatchItems, anchorBatches, proofUnits } from "../db/schema/index.js";
import { signUp } from "../http/auth-session.js";
import { processEvent } from "../pipeline/process-event.js";
import { APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY, createSubject } from "../http/subject-service.js";
import { cleanSystemControlPayload } from "../demo/demo-clean-payloads.js";
import { mvpAnchorBatchHashes, proofDigest } from "../protocol/anchor-batch-hash.js";
import {
  formatSandboxAnchorPayload,
  SANDBOX_ANCHOR_BATCH_MAX_UNITS,
  SOLANA_SANDBOX_ROUTE,
} from "./sandbox-anchor-constants.js";
import { runSandboxAnchorCoordinatorForSubject } from "./sandbox-anchor-coordinator.js";
import { simulatedSignatureFromBatchHash, simulatedSlotFromBatchHash } from "./solana-simulated-attestation.js";
import { submitSolanaDevnetMemo, ANCHOR_DEVNET_FUNDING_USER_MESSAGE, SolanaAnchorRpcError } from "./solana-devnet-anchor.js";
import { QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY } from "../qvac/qvac-sandbox-constants.js";

const CLEAR_QVAC_CHAIN_ENV = [
  "ANCHOR_MODE",
  "APROOF_QVAC_DEMO_MODE",
  "SOLANA_RPC_URL",
  "SOLANA_CLUSTER",
  "SOLANA_KEYPAIR_PATH",
  "SOLANA_TARGET_BALANCE_SOL",
  "SOLANA_AUTO_AIRDROP_DEVNET",
  "SOLANA_AUTOCREATE_DEVNET_WALLET",
  "SOLANA_MIN_BALANCE_LAMPORTS",
] as const;

beforeEach(() => {
  for (const k of CLEAR_QVAC_CHAIN_ENV) {
    delete process.env[k];
  }
  vi.mocked(submitSolanaDevnetMemo).mockReset();
  vi.mocked(submitSolanaDevnetMemo).mockRejectedValue(
    new Error("submitSolanaDevnetMemo invoked without explicit mock for this test"),
  );
});

describe("sandbox anchor route", () => {
  it("creates persisted batches with solana-sandbox label, deterministic hash, aproof:v1 payload, and simulated attestation", async () => {
    const { client, db } = await openPgliteMemory();
    try {
      const email = `anch-${randomUUID()}@aproof.test`;
      const su = await signUp(db, {
        email,
        password: "anchor_test_pw_123456",
        organization_name: "Anchor Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;

      const { subject_id: subjectId } = await createSubject(db, { organizationId: orgId, environmentId: envId, railType: "system" });

      const r = await processEvent(db, {
        organization_id: orgId,
        environment_id: envId,
        subject_id: subjectId,
        source_type_key: APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY,
        trace_id: "anchor-test-trace",
        occurred_at: new Date("2020-01-15T10:00:00.000Z"),
        payload: cleanSystemControlPayload(),
      });
      if (!r.ok) throw new Error("processEvent failed");

      const { batchesCreated } = await runSandboxAnchorCoordinatorForSubject(db, {
        subjectId,
        organizationId: orgId,
        environmentId: envId,
      });
      const unitsPerEvent = r.proof_units.length;
      const expectedBatches = Math.ceil(unitsPerEvent / SANDBOX_ANCHOR_BATCH_MAX_UNITS);
      expect(batchesCreated).toBe(expectedBatches);

      const [bcount] = await db.select({ c: count() }).from(anchorBatches);
      expect(Number(bcount?.c)).toBe(expectedBatches);

      const [b0] = await db.select().from(anchorBatches).orderBy(asc(anchorBatches.createdAt)).limit(1);
      expect(b0).toBeDefined();
      expect(b0!.chainName).toBe(SOLANA_SANDBOX_ROUTE);
      expect(b0!.chainFamily).toBe("solana");
      expect(b0!.cluster).toBe("sandbox-devnet");
      expect(b0!.externalAttested).toBe(false);
      expect(b0!.txRef).toBeNull();
      expect(b0!.anchorPayload).toBe(formatSandboxAnchorPayload(b0!.batchHash));
      expect(b0!.anchorPayload).toMatch(/^aproof:v1:[a-f0-9]+$/);
      expect(b0!.simulatedSignature).toBe(simulatedSignatureFromBatchHash(b0!.batchHash));
      expect(b0!.simulatedSlot).toBe(simulatedSlotFromBatchHash(b0!.batchHash));
      expect(simulatedSignatureFromBatchHash(b0!.batchHash)).toBe(
        simulatedSignatureFromBatchHash(b0!.batchHash),
      );

      const firstForBatch = await db
        .select({
          proofId: proofUnits.proofId,
          angle: proofUnits.angle,
          status: proofUnits.status,
          deltaCode: proofUnits.deltaCode,
        })
        .from(anchorBatchItems)
        .innerJoin(proofUnits, eq(proofUnits.proofId, anchorBatchItems.proofId))
        .where(eq(anchorBatchItems.batchId, b0!.id))
        .orderBy(asc(anchorBatchItems.ordinal));
        })
        .from(anchorBatchItems)
        .innerJoin(proofUnits, eq(proofUnits.proofId, anchorBatchItems.proofId))
        .where(eq(anchorBatchItems.batchId, b0!.id))
        .orderBy(asc(anchorBatchItems.ordinal));
      const h2 = mvpAnchorBatchHashes(
        firstForBatch.map((u) =>
          proofDigest({
            proof_id: u.proofId,
            angle: u.angle,
            status: u.status,
            delta_code: u.deltaCode,
          }),
        ),
      );
      expect(b0!.batchHash).toBe(h2.batchHash);

      const units = await db
        .select({ anchorState: proofUnits.anchorState })
        .from(proofUnits)
        .where(eq(proofUnits.subjectId, subjectId));
      for (const u of units) {
        expect(u.anchorState).toBe("confirmed");
      }
    } finally {
      await client.close();
    }
  }, 30_000);

  it("does not silently fallback to mock when solana-devnet config fails", async () => {
    const prev = {
      ANCHOR_MODE: process.env.ANCHOR_MODE,
      SOLANA_KEYPAIR_PATH: process.env.SOLANA_KEYPAIR_PATH,
      SOLANA_RPC_URL: process.env.SOLANA_RPC_URL,
      SOLANA_CLUSTER: process.env.SOLANA_CLUSTER,
      APROOF_QVAC_DEMO_MODE: process.env.APROOF_QVAC_DEMO_MODE,
    };
    process.env.APROOF_QVAC_DEMO_MODE = "devnet";
    process.env.ANCHOR_MODE = "solana-devnet";
    process.env.SOLANA_RPC_URL = "https://api.devnet.solana.com";
    process.env.SOLANA_CLUSTER = "devnet";
    process.env.SOLANA_KEYPAIR_PATH = "Z:/non-existent/anchor-devnet.json";
    const { client, db } = await openPgliteMemory();
    try {
      const su = await signUp(db, {
        email: `anch-fail-${randomUUID()}@aproof.test`,
        password: "anchor_test_pw_123456",
        organization_name: "Anchor Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;
      const { subject_id: subjectId } = await createSubject(db, { organizationId: orgId, environmentId: envId, railType: "system" });
      const r = await processEvent(db, {
        organization_id: orgId,
        environment_id: envId,
        subject_id: subjectId,
        source_type_key: APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY,
        trace_id: "anchor-test-fail-trace",
        occurred_at: new Date("2020-01-15T10:00:00.000Z"),
        payload: cleanSystemControlPayload(),
      });
      if (!r.ok) throw new Error("processEvent failed");
      await runSandboxAnchorCoordinatorForSubject(db, {
        subjectId,
        organizationId: orgId,
        environmentId: envId,
      });
      const [b0] = await db.select().from(anchorBatches).orderBy(asc(anchorBatches.createdAt)).limit(1);
      expect(b0).toBeDefined();
      expect(b0!.anchorMode).toBe("solana-devnet");
      expect(b0!.status).toBe("failed");
      expect(b0!.txSignature).toBeNull();
      expect(b0!.explorerUrl).toBeNull();
      expect(String(b0!.errorMessage ?? "")).toMatch(/SOLANA_CONFIG_INVALID/);
    } finally {
      process.env.ANCHOR_MODE = prev.ANCHOR_MODE;
      process.env.SOLANA_KEYPAIR_PATH = prev.SOLANA_KEYPAIR_PATH;
      process.env.SOLANA_RPC_URL = prev.SOLANA_RPC_URL;
      process.env.SOLANA_CLUSTER = prev.SOLANA_CLUSTER;
      process.env.APROOF_QVAC_DEMO_MODE = prev.APROOF_QVAC_DEMO_MODE;
      await client.close();
    }
  }, 30_000);

  it("devnet memo failure records funding error but proof units stay conformant", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aproof-coord-devnet-"));
    const kpPath = path.join(dir, "anchor-devnet.json");
    const kp = Keypair.generate();
    await writeFile(kpPath, JSON.stringify(Array.from(kp.secretKey)), "utf8");
    const prev = {
      ANCHOR_MODE: process.env.ANCHOR_MODE,
      SOLANA_KEYPAIR_PATH: process.env.SOLANA_KEYPAIR_PATH,
      SOLANA_RPC_URL: process.env.SOLANA_RPC_URL,
      SOLANA_CLUSTER: process.env.SOLANA_CLUSTER,
      SOLANA_AUTOCREATE_DEVNET_WALLET: process.env.SOLANA_AUTOCREATE_DEVNET_WALLET,
      APROOF_QVAC_DEMO_MODE: process.env.APROOF_QVAC_DEMO_MODE,
    };
    process.env.APROOF_QVAC_DEMO_MODE = "devnet";
    process.env.ANCHOR_MODE = "solana-devnet";
    process.env.SOLANA_RPC_URL = "https://api.devnet.solana.com";
    process.env.SOLANA_CLUSTER = "devnet";
    process.env.SOLANA_KEYPAIR_PATH = kpPath;
    process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = "false";
    vi.mocked(submitSolanaDevnetMemo).mockRejectedValue(new Error(ANCHOR_DEVNET_FUNDING_USER_MESSAGE));
    const { client, db } = await openPgliteMemory();
    try {
      const su = await signUp(db, {
        email: `anch-devnet-memo-${randomUUID()}@aproof.test`,
        password: "anchor_test_pw_123456",
        organization_name: "Anchor Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;
      const { subject_id: subjectId } = await createSubject(db, { organizationId: orgId, environmentId: envId, railType: "system" });
      const r = await processEvent(db, {
        organization_id: orgId,
        environment_id: envId,
        subject_id: subjectId,
        source_type_key: APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY,
        trace_id: "anchor-devnet-memo-trace",
        occurred_at: new Date("2020-01-15T10:00:00.000Z"),
        payload: cleanSystemControlPayload(),
      });
      if (!r.ok) throw new Error("processEvent failed");

      const unitsBefore = await db
        .select({ proofId: proofUnits.proofId, status: proofUnits.status })
        .from(proofUnits)
        .where(eq(proofUnits.subjectId, subjectId))
        .orderBy(asc(proofUnits.proofId));
      expect(unitsBefore.length).toBeGreaterThan(0);

      await runSandboxAnchorCoordinatorForSubject(db, {
        subjectId,
        organizationId: orgId,
        environmentId: envId,
      });

      expect(vi.mocked(submitSolanaDevnetMemo)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(submitSolanaDevnetMemo).mock.calls[0]![0].proofCount).toBe(7);
      const after = await db
        .select({ proofId: proofUnits.proofId, status: proofUnits.status, anchorState: proofUnits.anchorState })
        .from(proofUnits)
      expect(String(b0!.errorMessage ?? "")).toMatch(/funding|wallet_funding|FAILED_STEP=wallet_funding/i);
        .orderBy(asc(proofUnits.proofId));
      expect(after.map((u) => [u.proofId, u.status])).toEqual(unitsBefore.map((u) => [u.proofId, u.status]));
      expect(after.every((u) => u.anchorState === "failed")).toBe(true);
      const [b0] = await db.select().from(anchorBatches).orderBy(asc(anchorBatches.createdAt)).limit(1);
      expect(String(b0!.errorMessage ?? "")).toMatch(/FUNDING|wallet_funding|FAILED_STEP=wallet_funding/);
      expect(b0!.status).toBe("failed");
    } finally {
      process.env.ANCHOR_MODE = prev.ANCHOR_MODE;
      process.env.SOLANA_KEYPAIR_PATH = prev.SOLANA_KEYPAIR_PATH;
      process.env.SOLANA_RPC_URL = prev.SOLANA_RPC_URL;
      process.env.SOLANA_CLUSTER = prev.SOLANA_CLUSTER;
      process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = prev.SOLANA_AUTOCREATE_DEVNET_WALLET;
      process.env.APROOF_QVAC_DEMO_MODE = prev.APROOF_QVAC_DEMO_MODE;
      await client.close();
      await rm(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it("ANCHOR_MODE=solana-devnet without QVAC demo mode still uses real devnet memo when wallet is valid", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aproof-coord-devnet-default-"));
    const kpPath = path.join(dir, "anchor-devnet.json");
    const kp = Keypair.generate();
    await writeFile(kpPath, JSON.stringify(Array.from(kp.secretKey)), "utf8");
    const prev = {
      ANCHOR_MODE: process.env.ANCHOR_MODE,
      SOLANA_KEYPAIR_PATH: process.env.SOLANA_KEYPAIR_PATH,
      SOLANA_RPC_URL: process.env.SOLANA_RPC_URL,
      SOLANA_CLUSTER: process.env.SOLANA_CLUSTER,
      SOLANA_AUTOCREATE_DEVNET_WALLET: process.env.SOLANA_AUTOCREATE_DEVNET_WALLET,
      APROOF_QVAC_DEMO_MODE: process.env.APROOF_QVAC_DEMO_MODE,
    };
    delete process.env.APROOF_QVAC_DEMO_MODE;
    process.env.ANCHOR_MODE = "solana-devnet";
    process.env.SOLANA_RPC_URL = "https://api.devnet.solana.com";
    process.env.SOLANA_CLUSTER = "devnet";
    process.env.SOLANA_KEYPAIR_PATH = kpPath;
    process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = "false";
    vi.mocked(submitSolanaDevnetMemo).mockResolvedValue({
      tx_signature: "sig_devnet_unit",
      wallet_public_key: kp.publicKey.toBase58(),
      confirmation_status: "confirmed",
      explorer_url: "https://explorer.solana.com/tx/sig_devnet_unit?cluster=devnet",
      anchored_at: new Date().toISOString(),
      memo_payload: {},
      on_chain_slot: null,
    });
    const { client, db } = await openPgliteMemory();
    try {
      const su = await signUp(db, {
        email: `anch-default-devnet-${randomUUID()}@aproof.test`,
        password: "anchor_test_pw_123456",
        organization_name: "Anchor Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;
      const { subject_id: subjectId } = await createSubject(db, { organizationId: orgId, environmentId: envId, railType: "system" });
      const r = await processEvent(db, {
        organization_id: orgId,
        environment_id: envId,
        subject_id: subjectId,
        source_type_key: APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY,
        trace_id: "anchor-default-devnet-trace",
        occurred_at: new Date("2020-01-15T10:00:00.000Z"),
        payload: cleanSystemControlPayload(),
      });
      if (!r.ok) throw new Error("processEvent failed");
      await runSandboxAnchorCoordinatorForSubject(db, { subjectId, organizationId: orgId, environmentId: envId });
      expect(vi.mocked(submitSolanaDevnetMemo)).toHaveBeenCalled();
      const [b0] = await db.select().from(anchorBatches).orderBy(asc(anchorBatches.createdAt)).limit(1);
      expect(b0!.chainName).toBe("solana-devnet");
      expect(b0!.anchorMode).toBe("solana-devnet");
      expect(b0!.externalAttested).toBe(true);
      expect(b0!.txSignature).toBe("sig_devnet_unit");
      expect(b0!.simulatedSignature).toBeNull();
    } finally {
      process.env.ANCHOR_MODE = prev.ANCHOR_MODE;
      process.env.SOLANA_KEYPAIR_PATH = prev.SOLANA_KEYPAIR_PATH;
      process.env.SOLANA_RPC_URL = prev.SOLANA_RPC_URL;
      process.env.SOLANA_CLUSTER = prev.SOLANA_CLUSTER;
      process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = prev.SOLANA_AUTOCREATE_DEVNET_WALLET;
      process.env.APROOF_QVAC_DEMO_MODE = prev.APROOF_QVAC_DEMO_MODE;
  it("APROOF_QVAC_DEMO_MODE=devnet with ANCHOR_MODE=mock fails QVAC sandbox batch as solana-devnet (no silent sandbox)", async () => {
    const prev = {
      ANCHOR_MODE: process.env.ANCHOR_MODE,
      APROOF_QVAC_DEMO_MODE: process.env.APROOF_QVAC_DEMO_MODE,
    };
    process.env.APROOF_QVAC_DEMO_MODE = "devnet";
    process.env.ANCHOR_MODE = "mock";
    const { client, db } = await openPgliteMemory();
    try {
      const su = await signUp(db, {
        email: `anch-devnet-mismatch-${randomUUID()}@aproof.test`,
        password: "anchor_test_pw_123456",
        organization_name: "Anchor Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;
      const { subject_id: subjectId } = await createSubject(db, {
        organizationId: orgId,
        environmentId: envId,
        railType: "system",
        externalKey: QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY,
      });
        organization_name: "Anchor Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;
      const { subject_id: subjectId } = await createSubject(db, { organizationId: orgId, environmentId: envId, railType: "system" });
      const r = await processEvent(db, {
        organization_id: orgId,
        environment_id: envId,
        subject_id: subjectId,
        source_type_key: APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY,
        trace_id: "anchor-mismatch-trace",
        occurred_at: new Date("2020-01-15T10:00:00.000Z"),
        payload: cleanSystemControlPayload(),
      });
      if (!r.ok) throw new Error("processEvent failed");
      await runSandboxAnchorCoordinatorForSubject(db, { subjectId, organizationId: orgId, environmentId: envId });
      expect(vi.mocked(submitSolanaDevnetMemo)).not.toHaveBeenCalled();
      const [b0] = await db.select().from(anchorBatches).orderBy(asc(anchorBatches.createdAt)).limit(1);
      expect(b0!.anchorMode).toBe("solana-devnet");
      expect(b0!.status).toBe("failed");
      expect(b0!.chainName).toBe("solana-devnet");
      expect(String(b0!.errorMessage ?? "")).toMatch(/ANCHOR_MODE must be solana-devnet/);
    } finally {
      process.env.ANCHOR_MODE = prev.ANCHOR_MODE;
  it("QVAC sandbox subject + local demo + ANCHOR_MODE=solana-devnet persists solana-sandbox batch (no devnet memo)", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aproof-coord-qvac-sbox-"));
    const kpPath = path.join(dir, "anchor-devnet.json");
    const kp = Keypair.generate();
    await writeFile(kpPath, JSON.stringify(Array.from(kp.secretKey)), "utf8");
    const prev = {
      ANCHOR_MODE: process.env.ANCHOR_MODE,
      APROOF_QVAC_DEMO_MODE: process.env.APROOF_QVAC_DEMO_MODE,
      SOLANA_KEYPAIR_PATH: process.env.SOLANA_KEYPAIR_PATH,
      SOLANA_RPC_URL: process.env.SOLANA_RPC_URL,
      SOLANA_CLUSTER: process.env.SOLANA_CLUSTER,
      SOLANA_AUTOCREATE_DEVNET_WALLET: process.env.SOLANA_AUTOCREATE_DEVNET_WALLET,
    };
    process.env.APROOF_QVAC_DEMO_MODE = "local";
    process.env.ANCHOR_MODE = "solana-devnet";
    process.env.SOLANA_KEYPAIR_PATH = kpPath;
    process.env.SOLANA_RPC_URL = "https://api.devnet.solana.com";
    process.env.SOLANA_CLUSTER = "devnet";
    process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = "false";
    vi.mocked(submitSolanaDevnetMemo).mockResolvedValue({
      tx_signature: "sig_should_not_run",
      wallet_public_key: kp.publicKey.toBase58(),
      confirmation_status: "confirmed",
      explorer_url: "https://explorer.solana.com/tx/sig_should_not_run?cluster=devnet",
      anchored_at: new Date().toISOString(),
      memo_payload: {},
      on_chain_slot: null,
    });
    const { client, db } = await openPgliteMemory();
    try {
      const su = await signUp(db, {
        email: `anch-qvac-${randomUUID()}@aproof.test`,
        password: "anchor_test_pw_123456",
        organization_name: "Anchor Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;
      const { subject_id: subjectId } = await createSubject(db, {
        organizationId: orgId,
        environmentId: envId,
        railType: "system",
        externalKey: QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY,
      });
      const r = await processEvent(db, {
        organization_id: orgId,
        environment_id: envId,
        subject_id: subjectId,
        source_type_key: APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY,
        trace_id: "anchor-qvac-sandbox-trace",
        occurred_at: new Date("2020-01-15T10:00:00.000Z"),
        payload: cleanSystemControlPayload(),
      });
      if (!r.ok) throw new Error("processEvent failed");
      await runSandboxAnchorCoordinatorForSubject(db, { subjectId, organizationId: orgId, environmentId: envId });
      expect(vi.mocked(submitSolanaDevnetMemo)).not.toHaveBeenCalled();
      const [b0] = await db.select().from(anchorBatches).orderBy(asc(anchorBatches.createdAt)).limit(1);
      expect(b0!.chainName).toBe(SOLANA_SANDBOX_ROUTE);
      expect(b0!.anchorMode).toBe("sandbox");
      expect(b0!.proofCount).toBe(7);
      const items = await db
        .select({ c: count() })
        .from(anchorBatchItems)
        .where(eq(anchorBatchItems.batchId, b0!.id));
      expect(Number(items[0]?.c)).toBe(7);
    } finally {
      process.env.ANCHOR_MODE = prev.ANCHOR_MODE;
      process.env.APROOF_QVAC_DEMO_MODE = prev.APROOF_QVAC_DEMO_MODE;
      process.env.SOLANA_KEYPAIR_PATH = prev.SOLANA_KEYPAIR_PATH;
      process.env.SOLANA_RPC_URL = prev.SOLANA_RPC_URL;
      process.env.SOLANA_CLUSTER = prev.SOLANA_CLUSTER;
      process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = prev.SOLANA_AUTOCREATE_DEVNET_WALLET;
      await client.close();
      await rm(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it("QVAC sandbox subject + demo_mode=sandbox + ANCHOR_MODE=solana-devnet persists solana-sandbox batch (no devnet memo)", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aproof-coord-qvac-sbox2-"));
    const kpPath = path.join(dir, "anchor-devnet.json");
    const kp = Keypair.generate();
    await writeFile(kpPath, JSON.stringify(Array.from(kp.secretKey)), "utf8");
    const prev = {
      ANCHOR_MODE: process.env.ANCHOR_MODE,
      APROOF_QVAC_DEMO_MODE: process.env.APROOF_QVAC_DEMO_MODE,
      SOLANA_KEYPAIR_PATH: process.env.SOLANA_KEYPAIR_PATH,
      SOLANA_RPC_URL: process.env.SOLANA_RPC_URL,
      SOLANA_CLUSTER: process.env.SOLANA_CLUSTER,
      SOLANA_AUTOCREATE_DEVNET_WALLET: process.env.SOLANA_AUTOCREATE_DEVNET_WALLET,
    };
    process.env.APROOF_QVAC_DEMO_MODE = "sandbox";
    process.env.ANCHOR_MODE = "solana-devnet";
    process.env.SOLANA_KEYPAIR_PATH = kpPath;
    process.env.SOLANA_RPC_URL = "https://api.devnet.solana.com";
    process.env.SOLANA_CLUSTER = "devnet";
    process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = "false";
    vi.mocked(submitSolanaDevnetMemo).mockResolvedValue({
      tx_signature: "sig_should_not_run",
      wallet_public_key: kp.publicKey.toBase58(),
      confirmation_status: "confirmed",
      explorer_url: "https://explorer.solana.com/tx/sig_should_not_run?cluster=devnet",
      anchored_at: new Date().toISOString(),
      memo_payload: {},
      on_chain_slot: null,
    });
    const { client, db } = await openPgliteMemory();
    try {
      const su = await signUp(db, {
        email: `anch-qvac-sb-${randomUUID()}@aproof.test`,
        password: "anchor_test_pw_123456",
        organization_name: "Anchor Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;
      const { subject_id: subjectId } = await createSubject(db, {
        organizationId: orgId,
        environmentId: envId,
        railType: "system",
        externalKey: QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY,
      });
      const r = await processEvent(db, {
        organization_id: orgId,
        environment_id: envId,
        subject_id: subjectId,
        source_type_key: APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY,
        trace_id: "anchor-qvac-sandbox2-trace",
        occurred_at: new Date("2020-01-15T10:00:00.000Z"),
        payload: cleanSystemControlPayload(),
      });
      if (!r.ok) throw new Error("processEvent failed");
      await runSandboxAnchorCoordinatorForSubject(db, { subjectId, organizationId: orgId, environmentId: envId });
      expect(vi.mocked(submitSolanaDevnetMemo)).not.toHaveBeenCalled();
      const [b0] = await db.select().from(anchorBatches).orderBy(asc(anchorBatches.createdAt)).limit(1);
      expect(b0!.chainName).toBe(SOLANA_SANDBOX_ROUTE);
      expect(b0!.anchorMode).toBe("sandbox");
    } finally {
      process.env.ANCHOR_MODE = prev.ANCHOR_MODE;
      process.env.APROOF_QVAC_DEMO_MODE = prev.APROOF_QVAC_DEMO_MODE;
      process.env.SOLANA_KEYPAIR_PATH = prev.SOLANA_KEYPAIR_PATH;
      process.env.SOLANA_RPC_URL = prev.SOLANA_RPC_URL;
      process.env.SOLANA_CLUSTER = prev.SOLANA_CLUSTER;
      process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = prev.SOLANA_AUTOCREATE_DEVNET_WALLET;
      await client.close();
      await rm(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it("non-QVAC subject + local QVAC demo flag + ANCHOR_MODE=solana-devnet still submits devnet memo (mocked client)", async () => {
      await client.close();
    }
  }, 30_000);

  it("local QVAC demo + ANCHOR_MODE=solana-devnet submits devnet memo (mocked client)", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aproof-coord-local-devnet-"));
    const kpPath = path.join(dir, "anchor-devnet.json");
    const kp = Keypair.generate();
    await writeFile(kpPath, JSON.stringify(Array.from(kp.secretKey)), "utf8");
    const prev = {
      ANCHOR_MODE: process.env.ANCHOR_MODE,
      APROOF_QVAC_DEMO_MODE: process.env.APROOF_QVAC_DEMO_MODE,
      SOLANA_KEYPAIR_PATH: process.env.SOLANA_KEYPAIR_PATH,
      SOLANA_RPC_URL: process.env.SOLANA_RPC_URL,
      SOLANA_CLUSTER: process.env.SOLANA_CLUSTER,
      SOLANA_AUTOCREATE_DEVNET_WALLET: process.env.SOLANA_AUTOCREATE_DEVNET_WALLET,
    };
    process.env.APROOF_QVAC_DEMO_MODE = "local";
    process.env.ANCHOR_MODE = "solana-devnet";
    process.env.SOLANA_KEYPAIR_PATH = kpPath;
    process.env.SOLANA_RPC_URL = "https://api.devnet.solana.com";
    process.env.SOLANA_CLUSTER = "devnet";
    process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = "false";
    vi.mocked(submitSolanaDevnetMemo).mockResolvedValue({
      tx_signature: "sig_local_demo_devnet",
      wallet_public_key: kp.publicKey.toBase58(),
      confirmation_status: "confirmed",
      explorer_url: "https://explorer.solana.com/tx/sig_local_demo_devnet?cluster=devnet",
      anchored_at: new Date().toISOString(),
      memo_payload: {},
      on_chain_slot: null,
    });
    const { client, db } = await openPgliteMemory();
    try {
      const su = await signUp(db, {
        email: `anch-local-${randomUUID()}@aproof.test`,
        password: "anchor_test_pw_123456",
        organization_name: "Anchor Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;
      const { subject_id: subjectId } = await createSubject(db, { organizationId: orgId, environmentId: envId, railType: "system" });
      const r = await processEvent(db, {
        organization_id: orgId,
        environment_id: envId,
        subject_id: subjectId,
        source_type_key: APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY,
        trace_id: "anchor-local-trace",
        occurred_at: new Date("2020-01-15T10:00:00.000Z"),
        payload: cleanSystemControlPayload(),
      });
      if (!r.ok) throw new Error("processEvent failed");
      await runSandboxAnchorCoordinatorForSubject(db, { subjectId, organizationId: orgId, environmentId: envId });
      expect(vi.mocked(submitSolanaDevnetMemo)).toHaveBeenCalled();
      const [b0] = await db.select().from(anchorBatches).orderBy(asc(anchorBatches.createdAt)).limit(1);
      expect(b0!.anchorMode).toBe("solana-devnet");
      expect(b0!.chainName).toBe("solana-devnet");
      expect(b0!.txSignature).toBe("sig_local_demo_devnet");
      expect(b0!.simulatedSignature).toBeNull();
    } finally {
      process.env.ANCHOR_MODE = prev.ANCHOR_MODE;
      process.env.APROOF_QVAC_DEMO_MODE = prev.APROOF_QVAC_DEMO_MODE;
      process.env.SOLANA_KEYPAIR_PATH = prev.SOLANA_KEYPAIR_PATH;
      process.env.SOLANA_RPC_URL = prev.SOLANA_RPC_URL;
      process.env.SOLANA_CLUSTER = prev.SOLANA_CLUSTER;

  it("QVAC subject retried in local_sandbox after failed devnet batch reopens units (no second devnet memo)", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aproof-coord-qvac-reopen-"));
    const kpPath = path.join(dir, "anchor-devnet.json");
    const kp = Keypair.generate();
    await writeFile(kpPath, JSON.stringify(Array.from(kp.secretKey)), "utf8");
    const prev = {
      ANCHOR_MODE: process.env.ANCHOR_MODE,
      APROOF_QVAC_DEMO_MODE: process.env.APROOF_QVAC_DEMO_MODE,
      SOLANA_KEYPAIR_PATH: process.env.SOLANA_KEYPAIR_PATH,
      SOLANA_RPC_URL: process.env.SOLANA_RPC_URL,
      SOLANA_CLUSTER: process.env.SOLANA_CLUSTER,
      SOLANA_AUTOCREATE_DEVNET_WALLET: process.env.SOLANA_AUTOCREATE_DEVNET_WALLET,
    };
    process.env.APROOF_QVAC_DEMO_MODE = "devnet";
    process.env.ANCHOR_MODE = "solana-devnet";
    process.env.SOLANA_KEYPAIR_PATH = kpPath;
    process.env.SOLANA_RPC_URL = "https://api.devnet.solana.com";
    process.env.SOLANA_CLUSTER = "devnet";
    process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = "false";
    vi.mocked(submitSolanaDevnetMemo).mockRejectedValue(
      new SolanaAnchorRpcError("send_transaction", "RPC rate limited / 429"),
    );
    const { client, db } = await openPgliteMemory();
    try {
      const su = await signUp(db, {
        email: `anch-qvac-reopen-${randomUUID()}@aproof.test`,
        password: "anchor_test_pw_123456",
        organization_name: "Anchor Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;
      const { subject_id: subjectId } = await createSubject(db, {
        organizationId: orgId,
        environmentId: envId,
        railType: "system",
        externalKey: QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY,
      });
      const r = await processEvent(db, {
        organization_id: orgId,
        environment_id: envId,
        subject_id: subjectId,
        source_type_key: APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY,
        trace_id: "anchor-qvac-reopen-trace",
        occurred_at: new Date("2020-01-15T10:00:00.000Z"),
        payload: cleanSystemControlPayload(),
      });
      if (!r.ok) throw new Error("processEvent failed");
      const first = await runSandboxAnchorCoordinatorForSubject(db, {
        subjectId,
        organizationId: orgId,
        environmentId: envId,
      });
      expect(first.batchesCreated).toBe(1);
      expect(vi.mocked(submitSolanaDevnetMemo)).toHaveBeenCalledTimes(1);
      const mid = await db
        .select({ anchorState: proofUnits.anchorState })
        .from(proofUnits)
        .where(eq(proofUnits.subjectId, subjectId));
      expect(mid.every((u) => u.anchorState === "failed")).toBe(true);

      process.env.APROOF_QVAC_DEMO_MODE = "local";
      vi.mocked(submitSolanaDevnetMemo).mockClear();
      const second = await runSandboxAnchorCoordinatorForSubject(db, {
        subjectId,
        organizationId: orgId,
        environmentId: envId,
      });
      expect(second.batchesCreated).toBe(1);
      expect(vi.mocked(submitSolanaDevnetMemo)).not.toHaveBeenCalled();
      const batches = await db.select().from(anchorBatches).orderBy(asc(anchorBatches.createdAt));
      expect(batches.length).toBe(1);
      expect(batches[0]!.chainName).toBe(SOLANA_SANDBOX_ROUTE);
      expect(batches[0]!.anchorMode).toBe("sandbox");
      expect(batches[0]!.status).toBe("confirmed");
      const end = await db
        .select({ anchorState: proofUnits.anchorState })
        .from(proofUnits)
        .where(eq(proofUnits.subjectId, subjectId));
      expect(end.every((u) => u.anchorState === "confirmed")).toBe(true);
    } finally {
      process.env.ANCHOR_MODE = prev.ANCHOR_MODE;
      process.env.APROOF_QVAC_DEMO_MODE = prev.APROOF_QVAC_DEMO_MODE;
      process.env.SOLANA_KEYPAIR_PATH = prev.SOLANA_KEYPAIR_PATH;
      process.env.SOLANA_RPC_URL = prev.SOLANA_RPC_URL;
      process.env.SOLANA_CLUSTER = prev.SOLANA_CLUSTER;
      process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = prev.SOLANA_AUTOCREATE_DEVNET_WALLET;
      await client.close();
      await rm(dir, { recursive: true, force: true });
    }
  }, 30_000);
      process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = prev.SOLANA_AUTOCREATE_DEVNET_WALLET;
      await client.close();
      await rm(dir, { recursive: true, force: true });
    }
  }, 30_000);
});
