import { describe, expect, it } from "vitest";
import { assessQvacDevnetReadiness } from "./qvac-devnet-readiness.js";

describe("assessQvacDevnetReadiness", () => {
  it("returns READY_FOR_DEVNET_ANCHOR=false for local QVAC demo with mock anchor (effective local_sandbox)", async () => {
    const r = await assessQvacDevnetReadiness({
      env: {
        APROOF_QVAC_DEMO_MODE: "local",
        ANCHOR_MODE: "mock",
        SOLANA_CLUSTER: "devnet",
      },
    });
    expect(r.READY_FOR_DEVNET_ANCHOR).toBe(false);
    expect(r.FAILED_STEP).toBe("effective_mode");
    expect(r.lines.join("\n")).toMatch(/local_sandbox/);
  });

  it("requires explicit SOLANA_CLUSTER=devnet", async () => {
    const r = await assessQvacDevnetReadiness({
      env: {
        APROOF_QVAC_DEMO_MODE: "devnet",
        ANCHOR_MODE: "solana-devnet",
        SOLANA_RPC_URL: "https://api.devnet.solana.com",
      },
    });
    expect(r.READY_FOR_DEVNET_ANCHOR).toBe(false);
    expect(r.FAILED_STEP).toBe("invalid_SOLANA_CLUSTER");
    expect(String(r.ERROR ?? "")).toMatch(/explicitly set/);
  });

  it("returns false when QVAC devnet mode but ANCHOR_MODE is not solana-devnet", async () => {
    const r = await assessQvacDevnetReadiness({
      env: {
        APROOF_QVAC_DEMO_MODE: "devnet",
        ANCHOR_MODE: "mock",
        SOLANA_CLUSTER: "devnet",
      },
    });
    expect(r.READY_FOR_DEVNET_ANCHOR).toBe(false);
    expect(r.FAILED_STEP).toBe("env_not_loaded");
    expect(r.lines.join("\n")).toMatch(/ANCHOR_MODE must be solana-devnet/);
  });

  it("requires explicit SOLANA_RPC_URL when effective mode is solana_devnet", async () => {
    const r = await assessQvacDevnetReadiness({
      env: {
        APROOF_QVAC_DEMO_MODE: "devnet",
        ANCHOR_MODE: "solana-devnet",
        SOLANA_CLUSTER: "devnet",
      },
    });
    expect(r.READY_FOR_DEVNET_ANCHOR).toBe(false);
    expect(r.FAILED_STEP).toBe("missing_SOLANA_RPC_URL");
    expect(String(r.ERROR ?? "")).toMatch(/SOLANA_RPC_URL is required/);
  });

  it("returns false on missing keypair when aut-create is off", async () => {
    const r = await assessQvacDevnetReadiness({
      env: {
        APROOF_QVAC_DEMO_MODE: "devnet",
        ANCHOR_MODE: "solana-devnet",
        SOLANA_CLUSTER: "devnet",
        SOLANA_RPC_URL: "https://api.devnet.solana.com",
        SOLANA_KEYPAIR_PATH: "Z:/non-existent-qvac-ready-wallet.json",
        SOLANA_AUTOCREATE_DEVNET_WALLET: "",
      },
    });
    expect(r.READY_FOR_DEVNET_ANCHOR).toBe(false);
    expect(r.FAILED_STEP).toBe("wallet_missing");
  });
});
