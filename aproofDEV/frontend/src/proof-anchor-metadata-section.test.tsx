import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ProductProof } from "./api/types";
import { ProofAnchorMetadataSection } from "./app/components/proofs/proof-anchor-metadata-section";
import { ANCHOR_DEVNET_FAILURE_EXPLAINER } from "./constants/anchor-user-messages";

const pp: ProductProof = {
  proof_id: "p1",
  subject_id: "s1",
  subject_type: "service",
  event_type: "test",
  event_timestamp: "2026-01-01T00:00:00.000Z",
  proof_status: "conformant",
  proof_summary: "",
  angles: [],
  contract_valid: true,
  flags_count: 0,
  anchor_status: "failed",
  anchor_chain: "solana-devnet",
  created_at: "2026-01-01T00:00:00.000Z",
};

function renderWithQvacStatus(
  ui: ReactElement,
  qvacStatus: { demo_mode?: string; anchor_display?: string; effective_qvac_anchor_mode?: string } = {
    demo_mode: "local",
    anchor_display: "local_sandbox",
    effective_qvac_anchor_mode: "local_sandbox",
  },
) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  qc.setQueryData(["qvac-integration-status"], qvacStatus);
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("ProofAnchorMetadataSection", () => {
  it("labels Local sandbox anchor without Solana devnet wording", () => {
    const localPp = {
      ...pp,
      anchor_status: "anchored",
      anchor_chain: "sandbox",
      anchor_mode: "sandbox",
      anchor_tx_hash: null,
      proof_status: "verified",
    };
    renderWithQvacStatus(
      <ProofAnchorMetadataSection
        pp={localPp as unknown as ProductProof}
        anchorMetadata={{ anchor_mode: "sandbox" }}
      />,
    );
    expect(screen.getByText("Local sandbox anchor")).toBeInTheDocument();
    expect(screen.queryByText("Anchored on Solana Devnet")).not.toBeInTheDocument();
    expect(screen.getByText("Proof → Batch Root → Local Sandbox Anchor")).toBeInTheDocument();
  });

  it("uses Solana Devnet Tx chain label only when a real devnet signature is present", () => {
    const devnetPp = {
      ...pp,
      proof_status: "verified",
      anchor_status: "anchored",
      anchor_chain: "solana-devnet",
      anchor_mode: "solana-devnet",
      anchor_tx_hash: "5".repeat(88),
      anchor_explorer_url: "https://solana.fm/tx/abc?cluster=devnet-alpha",
      anchor_wallet_public_key: "9".repeat(44),
      anchor_confirmation_status: "confirmed",
    };
    renderWithQvacStatus(
      <ProofAnchorMetadataSection
        pp={devnetPp as unknown as ProductProof}
        anchorMetadata={{
          anchor_mode: "solana-devnet",
          status: "confirmed",
          tx_signature: devnetPp.anchor_tx_hash,
          explorer_url: devnetPp.anchor_explorer_url,
          wallet_public_key: devnetPp.anchor_wallet_public_key,
          confirmation_status: "confirmed",
        }}
      />,
      { demo_mode: "devnet", anchor_display: "solana_devnet", effective_qvac_anchor_mode: "solana_devnet" },
    );
    expect(screen.getByText("Proof → Batch Root → Solana Devnet Tx")).toBeInTheDocument();
    expect(screen.getByText("Anchored on Solana Devnet")).toBeInTheDocument();
  });

  it("does not claim a Solana Devnet transaction when devnet mode has no tx_signature", () => {
    const devnetPp = {
      ...pp,
      proof_status: "verified",
      anchor_status: "pending",
      anchor_chain: "solana-devnet",
      anchor_mode: "solana-devnet",
      anchor_tx_hash: null,
    };
    renderWithQvacStatus(
      <ProofAnchorMetadataSection
        pp={devnetPp as unknown as ProductProof}
        anchorMetadata={{
          anchor_mode: "solana-devnet",
          status: "pending",
          tx_signature: null,
        }}
      />,
      { demo_mode: "devnet", anchor_display: "solana_devnet", effective_qvac_anchor_mode: "solana_devnet" },
    );
    expect(screen.getByText("Proof → Batch Root → Solana Devnet Attempt")).toBeInTheDocument();
    expect(screen.queryByText("Proof → Batch Root → Solana Devnet Tx")).not.toBeInTheDocument();
    expect(screen.queryByText("Anchored on Solana Devnet")).not.toBeInTheDocument();
  });

  it("uses effective_qvac_anchor_mode for presentation (devnet chain UI when effective is devnet)", () => {
    const devnetPp = {
      ...pp,
      proof_status: "verified",
      anchor_status: "anchored",
      anchor_chain: "solana-devnet",
      anchor_mode: "solana-devnet",
      anchor_tx_hash: "5".repeat(88),
      anchor_explorer_url: "https://explorer.solana.com/tx/abc?cluster=devnet",
      anchor_wallet_public_key: "9".repeat(44),
      anchor_confirmation_status: "confirmed",
    };
    renderWithQvacStatus(
      <ProofAnchorMetadataSection
        pp={devnetPp as unknown as ProductProof}
        anchorMetadata={{
          anchor_mode: "solana-devnet",
          status: "confirmed",
          tx_signature: devnetPp.anchor_tx_hash,
          explorer_url: devnetPp.anchor_explorer_url,
          wallet_public_key: devnetPp.anchor_wallet_public_key,
          confirmation_status: "confirmed",
        }}
      />,
      {
        demo_mode: "devnet",
        anchor_display: "solana_devnet",
        effective_qvac_anchor_mode: "solana_devnet",
      },
    );
    expect(screen.queryByText("Local sandbox anchor")).not.toBeInTheDocument();
    expect(screen.getByText("Proof → Batch Root → Solana Devnet Tx")).toBeInTheDocument();
  });

  it("shows devnet funding/RPC explainer while proof remains conformant in the payload", () => {
    renderWithQvacStatus(
      <ProofAnchorMetadataSection
        pp={pp}
        anchorMetadata={{
          anchor_mode: "solana-devnet",
          status: "failed",
          network: "solana-devnet",
          error_message:
            "Solana devnet funding unavailable. Proof was generated, but transaction could not be submitted.",
        }}
      />,
      { demo_mode: "devnet", anchor_display: "solana_devnet", effective_qvac_anchor_mode: "solana_devnet" },
    );
    expect(screen.getByText(ANCHOR_DEVNET_FAILURE_EXPLAINER)).toBeInTheDocument();
  });

  it("never shows Local sandbox anchor labeling when devnet anchor failed and effective mode is solana_devnet", () => {
    const failed: ProductProof = {
      ...pp,
      anchor_status: "anchor_failed",
      anchor_chain: "solana-devnet",
      anchor_mode: "solana-devnet",
      anchor_tx_hash: null,
      anchor_error_message: "Solana devnet funding/RPC unavailable. Proof was generated and hashed.",
      solana_sandbox: undefined,
    };
    renderWithQvacStatus(
      <ProofAnchorMetadataSection
        pp={failed}
        anchorMetadata={{
          anchor_mode: "solana-devnet",
          status: "failed",
          network: "solana-devnet",
          error_message: failed.anchor_error_message ?? undefined,
        }}
      />,
      { demo_mode: "devnet", anchor_display: "solana_devnet", effective_qvac_anchor_mode: "solana_devnet" },
    );
    expect(screen.queryByText("Local sandbox anchor")).not.toBeInTheDocument();
    expect(screen.queryByText("Proof → Batch Root → Local Sandbox Anchor")).not.toBeInTheDocument();
    expect(screen.getByText("Proof → Batch Root → Solana Devnet Attempt")).toBeInTheDocument();
    expect(screen.getByText("Solana devnet anchor failed")).toBeInTheDocument();
  });

  it("local QVAC shows No Solana transaction for on-chain tx fields and omits devnet wallet rows", () => {
    const localPp = {
      ...pp,
      anchor_status: "anchored",
      anchor_chain: "solana-sandbox",
      anchor_mode: "sandbox",
      anchor_tx_hash: null,
      proof_status: "verified",
      solana_sandbox: {
        route: "solana-sandbox" as const,
        chain_family: "solana" as const,
        cluster: "sandbox-devnet",
        batch_hash: "abc",
        anchor_payload: "aproof:v1:deadbeef",
        simulated_signature: "ssim1_" + "a".repeat(64),
        simulated_slot: "123",
        simulated_commitment: "finalized",
        external_attested: false as const,
      },
    };
    renderWithQvacStatus(
      <ProofAnchorMetadataSection
        pp={localPp as unknown as ProductProof}
        anchorMetadata={{ anchor_mode: "sandbox" }}
      />,
    );
    expect(screen.getAllByText("No Solana transaction").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText("RPC rate limited / 429")).not.toBeInTheDocument();
    expect(screen.getByText("tx_signature")).toBeInTheDocument();
    expect(screen.getByText("explorer_url")).toBeInTheDocument();
    expect(screen.queryByText("wallet_public_key")).not.toBeInTheDocument();
    expect(screen.queryByText(/Sandbox anchor stored/)).not.toBeInTheDocument();
    const networkRow = screen.getByText("network").parentElement;
    expect(networkRow).toBeTruthy();
    expect(within(networkRow!).getByText("sandbox")).toBeInTheDocument();
  });

  it("local sandbox route still exposes simulated signature row", () => {
    const localPp = {
      ...pp,
      anchor_status: "anchored",
      anchor_chain: "sandbox",
      anchor_mode: "sandbox",
      anchor_tx_hash: null,
      proof_status: "verified",
      solana_sandbox: {
        route: "solana-sandbox" as const,
        chain_family: "solana" as const,
        cluster: "sandbox-devnet",
        batch_hash: "abc",
        anchor_payload: "aproof:v1:deadbeef",
        simulated_signature: "ssim1_" + "a".repeat(64),
        simulated_slot: "123",
        simulated_commitment: "finalized",
        external_attested: false as const,
      },
    };
    renderWithQvacStatus(
      <ProofAnchorMetadataSection
        pp={localPp as unknown as ProductProof}
        anchorMetadata={{ anchor_mode: "sandbox" }}
      />,
    );
    expect(screen.getByText("Local sandbox simulated signature")).toBeInTheDocument();
  });

  it("devnet proof overrides force-local when QVAC status reports local_sandbox but proof has solana-devnet (success)", () => {
    const devnetPp = {
      ...pp,
      proof_status: "verified",
      anchor_status: "anchored",
      anchor_chain: "solana-devnet",
      anchor_mode: "solana-devnet",
      anchor_tx_hash: "5".repeat(88),
      anchor_explorer_url: "https://explorer.solana.com/tx/abc?cluster=devnet",
      anchor_wallet_public_key: "9".repeat(44),
      anchor_confirmation_status: "confirmed",
    };
    renderWithQvacStatus(
      <ProofAnchorMetadataSection
        pp={devnetPp as unknown as ProductProof}
        anchorMetadata={{
          anchor_mode: "solana-devnet",
          status: "confirmed",
          tx_signature: devnetPp.anchor_tx_hash,
          explorer_url: devnetPp.anchor_explorer_url,
          wallet_public_key: devnetPp.anchor_wallet_public_key,
          confirmation_status: "confirmed",
        }}
      />,
      { demo_mode: "local", anchor_display: "local_sandbox", effective_qvac_anchor_mode: "local_sandbox" },
    );
    expect(screen.queryByText("Local sandbox anchor")).not.toBeInTheDocument();
    expect(screen.getByText("Proof → Batch Root → Solana Devnet Tx")).toBeInTheDocument();
    expect(screen.getByText("Anchored on Solana Devnet")).toBeInTheDocument();
  });

  it("devnet proof overrides force-local when QVAC status reports local_sandbox but proof has solana-devnet (failure)", () => {
    const devnetFailPp: ProductProof = {
      ...pp,
      anchor_status: "anchor_failed",
      anchor_chain: "solana-devnet",
      anchor_mode: "solana-devnet",
      anchor_tx_hash: null,
      anchor_error_message: "Solana devnet RPC unavailable.",
      solana_sandbox: undefined,
    };
    renderWithQvacStatus(
      <ProofAnchorMetadataSection
        pp={devnetFailPp}
        anchorMetadata={{
          anchor_mode: "solana-devnet",
          status: "failed",
          network: "solana-devnet",
          error_message: devnetFailPp.anchor_error_message ?? undefined,
        }}
      />,
      { demo_mode: "local", anchor_display: "local_sandbox", effective_qvac_anchor_mode: "local_sandbox" },
    );
    expect(screen.queryByText("Local sandbox anchor")).not.toBeInTheDocument();
    expect(screen.queryByText("Proof → Batch Root → Local Sandbox Anchor")).not.toBeInTheDocument();
    expect(screen.getByText("Proof → Batch Root → Solana Devnet Attempt")).toBeInTheDocument();
    expect(screen.getByText("Solana devnet anchor failed")).toBeInTheDocument();
  });
});
