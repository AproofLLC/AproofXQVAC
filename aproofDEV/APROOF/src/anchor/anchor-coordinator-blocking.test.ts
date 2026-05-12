import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  shouldAwaitPostEventsAnchorCoordinator,
  shouldAwaitSandboxIngestAnchorCoordinator,
} from "./anchor-coordinator-blocking.js";

describe("anchor coordinator blocking gates", () => {
  let envSnap: Record<string, string | undefined>;

  beforeEach(() => {
    envSnap = {
      APROOF_ANCHOR_BLOCKING: process.env.APROOF_ANCHOR_BLOCKING,
      APROOF_QVAC_DEMO_MODE: process.env.APROOF_QVAC_DEMO_MODE,
      ANCHOR_MODE: process.env.ANCHOR_MODE,
    };
  });

  afterEach(() => {
    for (const [k, v] of Object.entries(envSnap)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("sandbox ingest: explicit false => do not await", () => {
    process.env.APROOF_ANCHOR_BLOCKING = "false";
    expect(shouldAwaitSandboxIngestAnchorCoordinator()).toBe(false);
  });

  it("sandbox ingest: explicit true => await", () => {
    process.env.APROOF_ANCHOR_BLOCKING = "true";
    expect(shouldAwaitSandboxIngestAnchorCoordinator()).toBe(true);
  });

  it("sandbox ingest: unset defaults to non-blocking when not devnet", () => {
    delete process.env.APROOF_ANCHOR_BLOCKING;
    delete process.env.ANCHOR_MODE;
    delete process.env.APROOF_QVAC_DEMO_MODE;
    expect(shouldAwaitSandboxIngestAnchorCoordinator()).toBe(false);
  });

  it("sandbox ingest: solana-devnet + unset ANCHOR_BLOCKING => await", () => {
    delete process.env.APROOF_ANCHOR_BLOCKING;
    process.env.ANCHOR_MODE = "solana-devnet";
    delete process.env.APROOF_QVAC_DEMO_MODE;
    expect(shouldAwaitSandboxIngestAnchorCoordinator()).toBe(true);
  });

  it("sandbox ingest: QVAC demo devnet + unset ANCHOR_BLOCKING => await", () => {
    delete process.env.APROOF_ANCHOR_BLOCKING;
    process.env.APROOF_QVAC_DEMO_MODE = "devnet";
    delete process.env.ANCHOR_MODE;
    expect(shouldAwaitSandboxIngestAnchorCoordinator()).toBe(true);
  });

  it("POST /events: explicit QVAC local mode => non-blocking when ANCHOR_BLOCKING unset", () => {
    delete process.env.APROOF_ANCHOR_BLOCKING;
    process.env.APROOF_QVAC_DEMO_MODE = "local";
    delete process.env.ANCHOR_MODE;
    expect(shouldAwaitPostEventsAnchorCoordinator()).toBe(false);
  });

  it("POST /events: QVAC demo devnet => blocking when ANCHOR_BLOCKING unset", () => {
    delete process.env.APROOF_ANCHOR_BLOCKING;
    process.env.APROOF_QVAC_DEMO_MODE = "devnet";
    delete process.env.ANCHOR_MODE;
    expect(shouldAwaitPostEventsAnchorCoordinator()).toBe(true);
  });

  it("POST /events: ANCHOR_MODE=solana-devnet => blocking when ANCHOR_BLOCKING unset", () => {
    delete process.env.APROOF_ANCHOR_BLOCKING;
    process.env.ANCHOR_MODE = "solana-devnet";
    delete process.env.APROOF_QVAC_DEMO_MODE;
    expect(shouldAwaitPostEventsAnchorCoordinator()).toBe(true);
  });

  it("POST /events: no QVAC demo env => blocking when ANCHOR_BLOCKING unset", () => {
    delete process.env.APROOF_ANCHOR_BLOCKING;
    delete process.env.APROOF_QVAC_DEMO_MODE;
    delete process.env.ANCHOR_MODE;
    expect(shouldAwaitPostEventsAnchorCoordinator()).toBe(true);
  });

  it("POST /events: ANCHOR_BLOCKING=true forces await even in QVAC demo", () => {
    process.env.APROOF_ANCHOR_BLOCKING = "true";
    process.env.APROOF_QVAC_DEMO_MODE = "local";
    expect(shouldAwaitPostEventsAnchorCoordinator()).toBe(true);
  });
});
