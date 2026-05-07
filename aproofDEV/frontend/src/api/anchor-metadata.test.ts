import { describe, expect, it } from "vitest";
import { normalizeAnchorMetadataFromApi } from "./anchor-metadata";

describe("normalizeAnchorMetadataFromApi", () => {
  it("maps confirmation_pending when anchor_status requests it", () => {
    const out = normalizeAnchorMetadataFromApi({
      anchor_mode: "solana-devnet",
      anchor_status: "confirmation_pending",
      anchor_tx_hash: "sig1",
      anchor_explorer_url: "https://explorer.solana.com/tx/sig1?cluster=devnet",
    });
    expect(out.status).toBe("confirmation_pending");
    expect(out.tx_signature).toBe("sig1");
    expect(out.explorer_url).toContain("cluster=devnet");
  });

  it("syncs proof_count to proof_ids length when lists disagree with stale proof_count", () => {
    const ids = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"];
    const out = normalizeAnchorMetadataFromApi({
      anchor_mode: "solana-devnet",
      anchor_status: "anchor_failed",
      proof_ids: ids,
      proof_count: 1,
      error_message: "RPC rate limited / 429",
    });
    expect(out.proof_count).toBe(7);
    expect(out.proof_ids.length).toBe(7);
  });

  it("uses numeric proof_count when proof_ids is absent", () => {
    const out = normalizeAnchorMetadataFromApi({
      proof_count: 7,
      anchor_mode: "sandbox",
    });
    expect(out.proof_count).toBe(7);
  });

  it("maps canonical data", () => {
    const out = normalizeAnchorMetadataFromApi({
      batch_id: "b1",
      tx_signature: "sig1",
      network: "solana-devnet",
      status: "confirmed",
      proof_ids: ["p1"],
    });
    expect(out.batch_id).toBe("b1");
    expect(out.tx_signature).toBe("sig1");
    expect(out.status).toBe("confirmed");
    expect(out.proof_ids).toEqual(["p1"]);
  });

  it("infers sandbox mode and solana-sandbox network from anchor_chain alone", () => {
    const out = normalizeAnchorMetadataFromApi({
      anchor_chain: "solana-sandbox",
      anchor_batch_id: "b1",
      anchor_status: "anchored",
    });
    expect(out.anchor_mode).toBe("sandbox");
    expect(out.network).toBe("solana-sandbox");
  });

  it("maps legacy aliases", () => {
    const out = normalizeAnchorMetadataFromApi({
      anchor_batch_id: "b1",
      anchor_tx_hash: "sig1",
      anchor_chain: "solana-devnet",
      anchor_timestamp: "2026-01-01T00:00:00.000Z",
    });
    expect(out.batch_id).toBe("b1");
    expect(out.tx_signature).toBe("sig1");
    expect(out.network).toBe("solana-devnet");
    expect(out.anchored_at).toBe("2026-01-01T00:00:00.000Z");
  });

  it("keeps sandbox/mock distinct from devnet", () => {
    const out = normalizeAnchorMetadataFromApi({
      anchor_mode: "sandbox",
      anchor_batch_id: "b1",
      tx_signature: null,
    });
    expect(out.network).toBe("solana-sandbox");
    expect(out.status).toBe("mocked");
    expect(out.explorer_url).toBeNull();
  });

  it("prefers anchor_batch_id over batch_id when both present (proof record wins)", () => {
    const out = normalizeAnchorMetadataFromApi({
      batch_id: "batch-canonical",
      anchor_batch_id: "proof-attached",
    });
    expect(out.batch_id).toBe("proof-attached");
    expect(out.anchor_id).toBe("proof-attached");
  });

  it("uses solana-devnet network label when mode is devnet even without tx (no silent sandbox)", () => {
    const out = normalizeAnchorMetadataFromApi({
      anchor_mode: "solana-devnet",
      anchor_batch_id: "b1",
      tx_signature: null,
      error_message: "RPC unavailable",
    });
    expect(out.network).toBe("solana-devnet");
    expect(out.status).toBe("failed");
    expect(out.cluster).toBe("devnet");
  });

  it("strips devnet-looking fields when local QVAC demo forces sandbox display", () => {
    const out = normalizeAnchorMetadataFromApi(
      {
        anchor_mode: "solana-devnet",
        anchor_batch_id: "b1",
        anchor_tx_hash: "sigX",
        explorer_url: "https://explorer.example/s/sigX",
        wallet_public_key: "W1",
      },
      { forceLocalSandbox: true },
    );
    expect(out.network).toBe("solana-sandbox");
    expect(out.anchor_mode).toBe("sandbox");
    expect(out.tx_signature).toBeNull();
    expect(out.explorer_url).toBeNull();
    expect(out.wallet_public_key).toBeNull();
  });
});
