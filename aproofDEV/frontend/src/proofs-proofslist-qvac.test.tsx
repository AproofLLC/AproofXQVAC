import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ProofListItem } from "./api/types";
import { ProofsProofsList } from "./app/components/proofs/ProofsProofsList";

const mockUseProofs = vi.fn();
const mockUseProof = vi.fn();
const mockUseEvents = vi.fn();
const mockUseQvacIntegrationStatus = vi.fn();

vi.mock("./hooks/useProofs", () => ({
  useProofs: (subjectId: string | undefined) => mockUseProofs(subjectId),
}));

vi.mock("./hooks/useProof", () => ({
  useProof: (proofId: string | undefined) => mockUseProof(proofId),
}));

vi.mock("./hooks/useEvents", () => ({
  useEvents: (subjectId: string | undefined) => mockUseEvents(subjectId),
}));

vi.mock("./hooks/useQvacIntegrationStatus", () => ({
  useQvacIntegrationStatus: (subjectId: string | undefined) => mockUseQvacIntegrationStatus(subjectId),
}));

function wrap(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

function listItem(params: { proofId: string; label?: string; lineageId?: string; version?: number }): ProofListItem {
  return {
    proof_list_summary: {
      proof_id: params.proofId,
      event_id: `event-${params.proofId}`,
      event_timestamp: new Date().toISOString(),
      proof_status: "clean",
      proof_summary: params.label ?? "Proof summary",
      flags_count: 0,
      anchor_status: "confirmed",
      qvac_demo_action: "runtime_upgrade",
      qvac_scenario_label: params.label ?? "Scenario",
      qvac_scenario_summary: "Summary",
      qvac_expected_lineage_behavior: "preserve_lineage_increment_version",
      // The UI should never key or dedupe by lineage/version, but include them for realism.
      event_lineage_id: params.lineageId ?? "lineage-1",
      event_version: params.version ?? 1,
    } as any,
    product_proof: {
      proof_id: params.proofId,
      subject_id: "sub-1",
      subject_type: "artifact",
      event_type: "qvac",
      event_timestamp: new Date().toISOString(),
      proof_status: "clean",
      proof_summary: params.label ?? "Proof summary",
      angles: [],
      contract_valid: true,
      flags_count: 0,
      anchor_status: "confirmed",
      created_at: new Date().toISOString(),
      event_lineage_id: params.lineageId ?? "lineage-1",
      event_version: params.version ?? 1,
    },
  };
}

describe("ProofsProofsList QVAC rendering", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseQvacIntegrationStatus.mockReturnValue({ data: undefined, isLoading: false, error: null });
    mockUseEvents.mockReturnValue({ data: { items: [], page: { total: 0, limit: 100, offset: 0 } }, isLoading: false, error: null });
    mockUseProof.mockReturnValue({ data: undefined, isLoading: false, isError: false, error: null });
  });

  it("clean only renders 1 row", () => {
    mockUseProofs.mockReturnValue({
      data: {
        items: [listItem({ proofId: "proof-v1", label: "Clean Local Inference", lineageId: "lineage-same", version: 1 })],
        page: { total: 1, limit: 100, offset: 0 },
      },
      isLoading: false,
      error: null,
    });

    wrap(<ProofsProofsList subjectId="sub-1" demoMode demoRail="qvac_sandbox" shellResetEpoch={0} />);

    expect(screen.getByText("proof-v1")).toBeInTheDocument();
    expect(screen.queryByText("proof-v2")).toBeNull();
  });

  it("renders one row per proof_id (no lineage-based collapse)", () => {
    mockUseProofs.mockReturnValue({
      data: {
        items: [
          listItem({ proofId: "proof-v1", label: "Clean Local Inference", lineageId: "lineage-same", version: 1 }),
          listItem({ proofId: "proof-v2", label: "Runtime Upgrade", lineageId: "lineage-same", version: 2 }),
        ],
        page: { total: 2, limit: 100, offset: 0 },
      },
      isLoading: false,
      error: null,
    });

    wrap(<ProofsProofsList subjectId="sub-1" demoMode demoRail="qvac_sandbox" shellResetEpoch={0} />);

    // Proof IDs should both be visible simultaneously in the table.
    expect(screen.getByText("proof-v1")).toBeInTheDocument();
    expect(screen.getByText("proof-v2")).toBeInTheDocument();
  });

  it("clean + upgrade + upgrade renders 3 rows", () => {
    mockUseProofs.mockReturnValue({
      data: {
        items: [
          listItem({ proofId: "proof-v1", label: "Clean Local Inference", lineageId: "lineage-same", version: 1 }),
          listItem({ proofId: "proof-v2", label: "Runtime Upgrade", lineageId: "lineage-same", version: 2 }),
          listItem({ proofId: "proof-v3", label: "Runtime Upgrade", lineageId: "lineage-same", version: 3 }),
        ],
        page: { total: 3, limit: 100, offset: 0 },
      },
      isLoading: false,
      error: null,
    });

    wrap(<ProofsProofsList subjectId="sub-1" demoMode demoRail="qvac_sandbox" shellResetEpoch={0} />);

    expect(screen.getByText("proof-v1")).toBeInTheDocument();
    expect(screen.getByText("proof-v2")).toBeInTheDocument();
    expect(screen.getByText("proof-v3")).toBeInTheDocument();
  });

  it("clicking a row selects that proof_id (detail hook called with proof_id)", async () => {
    mockUseProofs.mockReturnValue({
      data: {
        items: [
          listItem({ proofId: "proof-v1", label: "Clean Local Inference", lineageId: "lineage-same", version: 1 }),
          listItem({ proofId: "proof-v2", label: "Runtime Upgrade", lineageId: "lineage-same", version: 2 }),
        ],
        page: { total: 2, limit: 100, offset: 0 },
      },
      isLoading: false,
      error: null,
    });

    wrap(<ProofsProofsList subjectId="sub-1" demoMode demoRail="qvac_sandbox" shellResetEpoch={0} />);

    // Initial selection picks first proof id.
    expect(mockUseProof.mock.calls.map((c) => c[0])).toContain("proof-v1");

    // Click second proof id text cell.
    fireEvent.click(screen.getByText("proof-v2"));
    // Flush state updates driven by click + effects.
    await Promise.resolve();

    // Component should call useProof with the newly selected proof id.
    expect(mockUseProof.mock.calls.map((c) => c[0])).toContain("proof-v2");
  });
});

