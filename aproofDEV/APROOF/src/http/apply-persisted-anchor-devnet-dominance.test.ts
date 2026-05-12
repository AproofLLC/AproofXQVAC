import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { Keypair } from "@solana/web3.js";
import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../anchor/solana-devnet-anchor.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../anchor/solana-devnet-anchor.js")>();
  return {
    ...actual,
    submitSolanaDevnetMemo: vi.fn(),
  };
});

import { openPgliteMemory } from "../db/pglite.js";
import { anchorBatches, proofUnits } from "../db/schema/index.js";
import { signUp } from "./auth-session.js";
import { processEvent } from "../pipeline/process-event.js";
import { APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY, createSubject } from "./subject-service.js";
import { cleanSystemControlPayload } from "../demo/demo-clean-payloads.js";
import { runSandboxAnchorCoordinatorForSubject } from "../anchor/sandbox-anchor-coordinator.js";
import { submitSolanaDevnetMemo, SolanaAnchorRpcError } from "../anchor/solana-devnet-anchor.js";
import { QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY } from "../qvac/qvac-sandbox-constants.js";
import { applyPersistedAnchorToProductProof } from "./apply-persisted-anchor-to-product-proof.js";
import type { ProductProof } from "../product/product-proof.js";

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

describe("applyPersistedAnchorToProductProof devnet dominance", () => {
  it("fallback ranking prefers devnet batch over sandbox batch when no primary is set", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aproof-devnet-dom-"));
    const kpPath = path.join(dir, "anchor-devnet.json");
    const kp = Keypair.generate();
    await writeFile(kpPath, JSON.stringify(Array.from(kp.secretKey)), "utf8");
    const { client, db } = await openPgliteMemory();
    try {
      const su = await signUp(db, {
        email: `devnet-dom-${randomUUID()}@aproof.test`,
        password: "devnet_dom_pw_123456",
        organization_name: "Devnet Dom Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;
      const { subject_id: subjectId } = await createSubject(db, {
        organizationId: orgId,
        environmentId: envId,
        railType: "system",
      });
      const r = await processEvent(db, {
        organization_id: orgId,
        environment_id: envId,
        subject_id: subjectId,
        source_type_key: APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY,
        trace_id: "devnet-dom-trace",
        occurred_at: new Date("2020-01-15T10:00:00.000Z"),
        payload: cleanSystemControlPayload(),
      });
      if (!r.ok) throw new Error("processEvent failed");

      process.env.ANCHOR_MODE = "solana-devnet";
      process.env.APROOF_QVAC_DEMO_MODE = "local";
      process.env.SOLANA_KEYPAIR_PATH = kpPath;
      process.env.SOLANA_RPC_URL = "https://api.devnet.solana.com";
      process.env.SOLANA_CLUSTER = "devnet";
      process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = "false";
      vi.mocked(submitSolanaDevnetMemo).mockResolvedValue({
        tx_signature: "sig_devnet_ranking_test",
        wallet_public_key: kp.publicKey.toBase58(),
        confirmation_status: "confirmed",
        explorer_url: "https://explorer.solana.com/tx/sig_devnet_ranking_test?cluster=devnet",
        anchored_at: new Date().toISOString(),
        memo_payload: {},
        on_chain_slot: null,
      });
      await runSandboxAnchorCoordinatorForSubject(db, {
        subjectId,
        organizationId: orgId,
        environmentId: envId,
      });

      const primaryUnit = await db
        .select({ proofId: proofUnits.proofId, anchorBatchId: proofUnits.anchorBatchId })
        .from(proofUnits)
        .where(eq(proofUnits.eventId, r.event_id))
        .limit(1);
      expect(primaryUnit.length).toBeGreaterThan(0);

      const mockProof = {
        proof_id: primaryUnit[0]!.proofId,
      } as ProductProof;
      await applyPersistedAnchorToProductProof(db, r.event_id, mockProof);

      expect(mockProof.anchor_chain).toBe("solana-devnet");
      expect(mockProof.anchor_mode).toBe("solana-devnet");
      expect(mockProof.anchor_tx_hash).toBe("sig_devnet_ranking_test");
      expect(mockProof.anchor_status).toBe("anchored");
    } finally {
      await client.close();
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("successful devnet primary produces correct metadata fields", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aproof-devnet-succ-"));
    const kpPath = path.join(dir, "anchor-devnet.json");
    const kp = Keypair.generate();
    await writeFile(kpPath, JSON.stringify(Array.from(kp.secretKey)), "utf8");
    const { client, db } = await openPgliteMemory();
    try {
      const su = await signUp(db, {
        email: `devnet-succ-${randomUUID()}@aproof.test`,
        password: "devnet_succ_pw_123456",
        organization_name: "Devnet Succ Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;
      const { subject_id: subjectId } = await createSubject(db, {
        organizationId: orgId,
        environmentId: envId,
        railType: "system",
      });
      const r = await processEvent(db, {
        organization_id: orgId,
        environment_id: envId,
        subject_id: subjectId,
        source_type_key: APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY,
        trace_id: "devnet-succ-trace",
        occurred_at: new Date("2020-01-15T10:00:00.000Z"),
        payload: cleanSystemControlPayload(),
      });
      if (!r.ok) throw new Error("processEvent failed");

      process.env.ANCHOR_MODE = "solana-devnet";
      process.env.APROOF_QVAC_DEMO_MODE = "local";
      process.env.SOLANA_KEYPAIR_PATH = kpPath;
      process.env.SOLANA_RPC_URL = "https://api.devnet.solana.com";
      process.env.SOLANA_CLUSTER = "devnet";
      process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = "false";
      vi.mocked(submitSolanaDevnetMemo).mockResolvedValue({
        tx_signature: "sig_devnet_dom_test",
        wallet_public_key: kp.publicKey.toBase58(),
        confirmation_status: "confirmed",
        explorer_url: "https://explorer.solana.com/tx/sig_devnet_dom_test?cluster=devnet",
        anchored_at: new Date().toISOString(),
        memo_payload: {},
        on_chain_slot: "12345",
      });
      await runSandboxAnchorCoordinatorForSubject(db, {
        subjectId,
        organizationId: orgId,
        environmentId: envId,
      });

      const primaryUnit = await db
        .select({ proofId: proofUnits.proofId })
        .from(proofUnits)
        .where(eq(proofUnits.eventId, r.event_id))
        .limit(1);

      const mockProof = {
        proof_id: primaryUnit[0]!.proofId,
      } as ProductProof;
      await applyPersistedAnchorToProductProof(db, r.event_id, mockProof);

      expect(mockProof.anchor_status).toBe("anchored");
      expect(mockProof.anchor_chain).toBe("solana-devnet");
      expect(mockProof.anchor_mode).toBe("solana-devnet");
      expect(mockProof.anchor_tx_hash).toBe("sig_devnet_dom_test");
      expect(mockProof.anchor_explorer_url).toContain("explorer.solana.com");
      expect(mockProof.anchor_wallet_public_key).toBe(kp.publicKey.toBase58());
      expect(mockProof.anchor_on_chain_slot).toBe("12345");
      expect(mockProof.anchor_failure_step).toBeNull();
      expect(mockProof.anchor_error_message).toBeNull();
    } finally {
      await client.close();
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("failed devnet batch exposes failure metadata without sandbox collapse", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aproof-devnet-fail-meta-"));
    const kpPath = path.join(dir, "anchor-devnet.json");
    const kp = Keypair.generate();
    await writeFile(kpPath, JSON.stringify(Array.from(kp.secretKey)), "utf8");
    const { client, db } = await openPgliteMemory();
    try {
      const su = await signUp(db, {
        email: `devnet-fail-${randomUUID()}@aproof.test`,
        password: "devnet_fail_pw_123456",
        organization_name: "Devnet Fail Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;
      const { subject_id: subjectId } = await createSubject(db, {
        organizationId: orgId,
        environmentId: envId,
        railType: "system",
      });
      const r = await processEvent(db, {
        organization_id: orgId,
        environment_id: envId,
        subject_id: subjectId,
        source_type_key: APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY,
        trace_id: "devnet-fail-meta-trace",
        occurred_at: new Date("2020-01-15T10:00:00.000Z"),
        payload: cleanSystemControlPayload(),
      });
      if (!r.ok) throw new Error("processEvent failed");

      process.env.ANCHOR_MODE = "solana-devnet";
      process.env.APROOF_QVAC_DEMO_MODE = "devnet";
      process.env.SOLANA_KEYPAIR_PATH = kpPath;
      process.env.SOLANA_RPC_URL = "https://api.devnet.solana.com";
      process.env.SOLANA_CLUSTER = "devnet";
      process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = "false";
      vi.mocked(submitSolanaDevnetMemo).mockRejectedValue(
        new SolanaAnchorRpcError("send_transaction", "Transaction simulation failed: insufficient lamports"),
      );
      await runSandboxAnchorCoordinatorForSubject(db, {
        subjectId,
        organizationId: orgId,
        environmentId: envId,
      });

      const primaryUnit = await db
        .select({ proofId: proofUnits.proofId })
        .from(proofUnits)
        .where(eq(proofUnits.eventId, r.event_id))
        .limit(1);

      const mockProof = {
        proof_id: primaryUnit[0]!.proofId,
      } as ProductProof;
      await applyPersistedAnchorToProductProof(db, r.event_id, mockProof);

      expect(mockProof.anchor_status).toBe("anchor_failed");
      expect(mockProof.anchor_chain).toBe("solana-devnet");
      expect(mockProof.anchor_mode).toBe("solana-devnet");
      expect(mockProof.anchor_tx_hash).toBeNull();
      expect(mockProof.anchor_explorer_url).toBeNull();
      expect(mockProof.anchor_failure_step).toBe("send_transaction");
      expect(mockProof.anchor_error_message).toBeTruthy();
    } finally {
      await client.close();
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("devnet batch never produces ssim1_ simulated signature in product proof", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aproof-devnet-nosim-"));
    const kpPath = path.join(dir, "anchor-devnet.json");
    const kp = Keypair.generate();
    await writeFile(kpPath, JSON.stringify(Array.from(kp.secretKey)), "utf8");
    const { client, db } = await openPgliteMemory();
    try {
      const su = await signUp(db, {
        email: `devnet-nosim-${randomUUID()}@aproof.test`,
        password: "devnet_nosim_pw_123456",
        organization_name: "Devnet NoSim Org",
      });
      if (!su.ok) throw new Error("signUp failed");
      const { organization_id: orgId, environment_id: envId } = su;
      const { subject_id: subjectId } = await createSubject(db, {
        organizationId: orgId,
        environmentId: envId,
        railType: "system",
      });
      const r = await processEvent(db, {
        organization_id: orgId,
        environment_id: envId,
        subject_id: subjectId,
        source_type_key: APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY,
        trace_id: "devnet-nosim-trace",
        occurred_at: new Date("2020-01-15T10:00:00.000Z"),
        payload: cleanSystemControlPayload(),
      });
      if (!r.ok) throw new Error("processEvent failed");

      process.env.ANCHOR_MODE = "solana-devnet";
      process.env.APROOF_QVAC_DEMO_MODE = "local";
      process.env.SOLANA_KEYPAIR_PATH = kpPath;
      process.env.SOLANA_RPC_URL = "https://api.devnet.solana.com";
      process.env.SOLANA_CLUSTER = "devnet";
      process.env.SOLANA_AUTOCREATE_DEVNET_WALLET = "false";
      vi.mocked(submitSolanaDevnetMemo).mockResolvedValue({
        tx_signature: "real_devnet_sig_abc",
        wallet_public_key: kp.publicKey.toBase58(),
        confirmation_status: "confirmed",
        explorer_url: "https://explorer.solana.com/tx/real_devnet_sig_abc?cluster=devnet",
        anchored_at: new Date().toISOString(),
        memo_payload: {},
        on_chain_slot: null,
      });
      await runSandboxAnchorCoordinatorForSubject(db, {
        subjectId,
        organizationId: orgId,
        environmentId: envId,
      });

      const [batch] = await db.select().from(anchorBatches).limit(1);
      expect(batch!.simulatedSignature).toBeNull();
      expect(batch!.txSignature).toBe("real_devnet_sig_abc");

      const primaryUnit = await db
        .select({ proofId: proofUnits.proofId })
        .from(proofUnits)
        .where(eq(proofUnits.eventId, r.event_id))
        .limit(1);

      const mockProof = { proof_id: primaryUnit[0]!.proofId } as ProductProof;
      await applyPersistedAnchorToProductProof(db, r.event_id, mockProof);

      expect(mockProof.anchor_tx_hash).toBe("real_devnet_sig_abc");
      expect(mockProof.anchor_tx_hash).not.toMatch(/^ssim1_/);
    } finally {
      await client.close();
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
