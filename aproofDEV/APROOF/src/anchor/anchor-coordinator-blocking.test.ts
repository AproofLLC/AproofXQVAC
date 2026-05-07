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

  it("sandbox ingest: unset defaults to non-blocking", () => {
    delete process.env.APROOF_ANCHOR_BLOCKING;
    expect(shouldAwaitSandboxIngestAnchorCoordinator()).toBe(false);
  });

  it("POST /events: explicit QVAC local mode => non-blocking when ANCHOR_BLOCKING unset", () => {
    delete process.env.APROOF_ANCHOR_BLOCKING;
    process.env.APROOF_QVAC_DEMO_MODE = "local";
    expect(shouldAwaitPostEventsAnchorCoordinator()).toBe(false);
  });

  it("POST /events: no QVAC demo env => blocking when ANCHOR_BLOCKING unset", () => {
    delete process.env.APROOF_ANCHOR_BLOCKING;
    delete process.env.APROOF_QVAC_DEMO_MODE;
    expect(shouldAwaitPostEventsAnchorCoordinator()).toBe(true);
  });

  it("POST /events: ANCHOR_BLOCKING=true forces await even in QVAC demo", () => {
    process.env.APROOF_ANCHOR_BLOCKING = "true";
    process.env.APROOF_QVAC_DEMO_MODE = "local";
    expect(shouldAwaitPostEventsAnchorCoordinator()).toBe(true);
  });
});
