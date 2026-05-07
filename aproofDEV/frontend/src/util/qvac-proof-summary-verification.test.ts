import { describe, expect, it } from "vitest";
import { computeProofSummaryVerificationCopy } from "./qvac-proof-summary-verification";

const devnetPp = {
  anchor_mode: "solana-devnet" as const,
  anchor_status: "anchored" as const,
  anchor_tx_hash: "sig".repeat(20),
  anchor_explorer_url: "https://explorer.solana.com/tx/abc?cluster=devnet",
  anchor_chain: "solana-devnet" as const,
};

describe("computeProofSummaryVerificationCopy", () => {
  it("shows Solana devnet anchor headline only when chain-ready and verification is valid", () => {
    const r = computeProofSummaryVerificationCopy(devnetPp, "valid");
    expect(r.showVerifiedAgainstSolanaDevnetAnchor).toBe(true);
    expect(r.showProofVerifiedLocally).toBe(false);
    expect(r.showVerifiedAgainstAnchoredRoot).toBe(false);
    expect(r.showSandboxProofBatchGenerated).toBe(false);
  });

  it("anchor_failed + no on-chain attestation => local_valid messaging, never anchored-root headline", () => {
    const r = computeProofSummaryVerificationCopy(
      {
        ...devnetPp,
        anchor_status: "anchor_failed",
        anchor_tx_hash: null,
        anchor_explorer_url: null,
      },
      "local_valid",
    );
    expect(r.showVerifiedAgainstSolanaDevnetAnchor).toBe(false);
    expect(r.showVerifiedAgainstAnchoredRoot).toBe(false);
    expect(r.showProofVerifiedLocally).toBe(true);
  });

  it("anchor_failed + valid (mis-synced) still never shows anchored-root; shows local line", () => {
    const r = computeProofSummaryVerificationCopy(
      {
        ...devnetPp,
        anchor_status: "anchor_failed",
        anchor_tx_hash: null,
        anchor_explorer_url: null,
      },
      "valid",
    );
    expect(r.showVerifiedAgainstAnchoredRoot).toBe(false);
    expect(r.showProofVerifiedLocally).toBe(true);
  });

  it("does not show success lines while verification is loading", () => {
    const r = computeProofSummaryVerificationCopy(devnetPp, "loading");
    expect(r.showVerifiedAgainstSolanaDevnetAnchor).toBe(false);
    expect(r.showProofVerifiedLocally).toBe(false);
    expect(r.showVerifiedAgainstAnchoredRoot).toBe(false);
    expect(r.showSandboxProofBatchGenerated).toBe(false);
  });

  it("sandbox/mock valid never uses misleading anchored-root headline", () => {
    const r = computeProofSummaryVerificationCopy(
      {
        anchor_mode: "sandbox",
        anchor_status: "anchored",
        anchor_tx_hash: null,
        anchor_explorer_url: null,
        anchor_chain: "sandbox",
      },
      "valid",
    );
    expect(r.showVerifiedAgainstSolanaDevnetAnchor).toBe(false);
    expect(r.showVerifiedAgainstAnchoredRoot).toBe(false);
    expect(r.showSandboxProofBatchGenerated).toBe(false);
    expect(r.showSandboxAnchorStored).toBe(false);
  });

  it("solana-sandbox chain alone enables sandbox success copy without qvacSandboxPresentation opt", () => {
    const r = computeProofSummaryVerificationCopy(
      {
        anchor_mode: "sandbox",
        anchor_status: "anchored",
        anchor_tx_hash: null,
        anchor_explorer_url: null,
        anchor_chain: "solana-sandbox",
      },
      "valid",
    );
    expect(r.showVerifiedAgainstAnchoredRoot).toBe(false);
    expect(r.showProofVerifiedLocally).toBe(true);
    expect(r.showSandboxProofBatchGenerated).toBe(true);
    expect(r.showSandboxAnchorStored).toBe(true);
  });

  it("QVAC sandbox presentation shows batch + anchor lines, not devnet headlines", () => {
    const r = computeProofSummaryVerificationCopy(
      {
        anchor_mode: "sandbox",
        anchor_status: "anchored",
        anchor_tx_hash: null,
        anchor_explorer_url: null,
        anchor_chain: "solana-sandbox",
      },
      "valid",
      { qvacSandboxPresentation: true },
    );
    expect(r.showVerifiedAgainstSolanaDevnetAnchor).toBe(false);
    expect(r.showVerifiedAgainstAnchoredRoot).toBe(false);
    expect(r.showProofVerifiedLocally).toBe(true);
    expect(r.showSandboxProofBatchGenerated).toBe(true);
    expect(r.showSandboxAnchorStored).toBe(true);
  });
});
