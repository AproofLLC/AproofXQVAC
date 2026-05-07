import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { LineageDetail, LineageListItem } from "./api/types";
import { ProofsTraceability } from "./app/components/proofs/ProofsTraceability";
import { demoTraceabilityProgressionEmptyMessage } from "./util/demo-scenario-copy";

const mockUseLineages = vi.fn();
const mockUseLineage = vi.fn();
const mockUseIntegrationStatus = vi.fn();
const mockUseProof = vi.fn();

vi.mock("./hooks/useLineages", () => ({
  useLineages: (subjectId: string | undefined) => mockUseLineages(subjectId),
}));

vi.mock("./hooks/useLineage", () => ({
  useLineage: (lineageId: string | undefined) => mockUseLineage(lineageId),
}));

vi.mock("./hooks/useIntegrationStatus", () => ({
  useIntegrationStatus: (subjectId: string | undefined) => mockUseIntegrationStatus(subjectId),
}));

vi.mock("./hooks/useProof", () => ({
  useProof: (proofId: string | undefined) => mockUseProof(proofId),
}));

function wrap(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

const listItem = (partial: Partial<LineageListItem> & Pick<LineageListItem, "lineage_id" | "version_count">): LineageListItem => ({
  artifact_id: null,
  artifact_summary: null,
  first_seen: null,
  last_updated: null,
  ...partial,
});

describe("ProofsTraceability QVAC demo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows progression empty copy when demo lineages list is empty", () => {
    mockUseIntegrationStatus.mockReturnValue({ data: undefined, isLoading: false });
    mockUseLineages.mockReturnValue({
      data: { items: [], page: { total: 0, limit: 100, offset: 0 } },
      isLoading: false,
      error: null,
    });
    mockUseLineage.mockReturnValue({ data: undefined, isLoading: false, error: null });
    mockUseProof.mockReturnValue({ data: undefined, isLoading: false, isError: false });

    wrap(<ProofsTraceability subjectId="sub-1" demoMode shellResetEpoch={0} />);

    expect(screen.getByText(demoTraceabilityProgressionEmptyMessage())).toBeTruthy();
  });

  it("in demo mode hides version_count=1 rows and only requests detail for a progressed lineage", () => {
    mockUseIntegrationStatus.mockReturnValue({ data: undefined, isLoading: false });
    mockUseLineages.mockReturnValue({
      data: {
        items: [
          listItem({ lineage_id: "lineage-single", version_count: 1 }),
          listItem({ lineage_id: "lineage-progressed", version_count: 2 }),
        ],
        page: { total: 2, limit: 100, offset: 0 },
      },
      isLoading: false,
      error: null,
    });

    const detailForProgressed: LineageDetail = {
      lineage_id: "lineage-progressed",
      artifact_id: "art-1",
      ordered_event_sequence: [],
      related_proofs: [],
      version_progression: [],
      anchor_linkage: [],
      artifact_identity: { artifact_id: "art-1", stable_identity_summary: null, metadata: {} },
      version_timeline: [
        {
          event_id: "e1",
          version: 1,
          timestamp: new Date().toISOString(),
          canonical_hash: "h1",
          proof_id: "p1",
        },
        {
          event_id: "e2",
          version: 2,
          timestamp: new Date().toISOString(),
          canonical_hash: "h2",
          proof_id: "p2",
        },
      ],
      delta_inspector: [],
      anchor_mapping: [],
      metadata: {},
    };

    mockUseLineage.mockImplementation((id: string | undefined) => ({
      data: id === "lineage-progressed" ? detailForProgressed : undefined,
      isLoading: false,
      error: null,
    }));
    mockUseProof.mockReturnValue({ data: undefined, isLoading: false, isError: false });

    wrap(<ProofsTraceability subjectId="sub-1" demoMode shellResetEpoch={0} />);

    expect(screen.queryByText("lineage-single")).toBeNull();
    expect(screen.getAllByText("lineage-progressed").length).toBeGreaterThanOrEqual(1);

    const lineageCalls = mockUseLineage.mock.calls.map((c) => c[0]);
    expect(lineageCalls).toContain("lineage-progressed");
    expect(lineageCalls).not.toContain("lineage-single");
  });

  it("in demo mode shows empty state when API returns only single-version lineages", () => {
    mockUseIntegrationStatus.mockReturnValue({ data: undefined, isLoading: false });
    mockUseLineages.mockReturnValue({
      data: {
        items: [listItem({ lineage_id: "only-one", version_count: 1 })],
        page: { total: 1, limit: 100, offset: 0 },
      },
      isLoading: false,
      error: null,
    });
    mockUseLineage.mockReturnValue({ data: undefined, isLoading: false, error: null });
    mockUseProof.mockReturnValue({ data: undefined, isLoading: false, isError: false });

    wrap(<ProofsTraceability subjectId="sub-1" demoMode shellResetEpoch={0} />);

    expect(screen.getByText(demoTraceabilityProgressionEmptyMessage())).toBeTruthy();
    expect(screen.queryByText("only-one")).toBeNull();
  });

  it("in non-demo mode shows all lineage rows from the API", () => {
    mockUseIntegrationStatus.mockReturnValue({ data: undefined, isLoading: false });
    mockUseLineages.mockReturnValue({
      data: {
        items: [
          listItem({ lineage_id: "lineage-single", version_count: 1 }),
          listItem({ lineage_id: "lineage-progressed", version_count: 2 }),
        ],
        page: { total: 2, limit: 100, offset: 0 },
      },
      isLoading: false,
      error: null,
    });
    mockUseLineage.mockReturnValue({ data: undefined, isLoading: false, error: null });
    mockUseProof.mockReturnValue({ data: undefined, isLoading: false, isError: false });

    wrap(<ProofsTraceability subjectId="sub-1" demoMode={false} shellResetEpoch={0} />);

    expect(screen.getByText("lineage-single")).toBeTruthy();
    expect(screen.getByText("lineage-progressed")).toBeTruthy();
  });
});
