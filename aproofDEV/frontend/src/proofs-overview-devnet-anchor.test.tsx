import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { SubjectOverview } from "./api/types";
import { ProofsOverview } from "./app/components/proofs/ProofsOverview";
import { ANCHOR_DEVNET_FAILURE_EXPLAINER } from "./constants/anchor-user-messages";

const mockUseOverview = vi.fn();

vi.mock("./hooks/useOverview", () => ({
  useOverview: (_subjectId: string) => mockUseOverview(),
}));
vi.mock("./hooks/useSession", () => ({
  useSession: () => ({ data: { environment_mode: "testnet" as const }, isLoading: false }),
}));
vi.mock("./hooks/useUserLogSummary", () => ({
  useUserLogSummary: () => ({ isLoading: false, data: undefined }),
}));
vi.mock("./hooks/useIntegrationStatus", () => ({
  useIntegrationStatus: () => ({ isLoading: false, data: undefined }),
}));
vi.mock("./hooks/useIntegrationBootstrap", () => ({
  useIntegrationBootstrap: () => ({ isLoading: false, data: undefined }),
}));

function wrap(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

function baseOverview(): SubjectOverview {
  return {
    subject_header: {
      subject_id: "s1",
      subject_type: "service",
      organization_id: "o1",
      environment_id: "e1",
      environment: "sandbox",
      display_name: "QVAC Local AI Runtime",
      external_key: "qvac_local_ai_runtime",
      created_at: "2026-01-01T00:00:00.000Z",
      latest_event_timestamp: "2026-01-01T00:00:01.000Z",
      latest_proof_timestamp: "2026-01-01T00:00:02.000Z",
      latest_anchor_timestamp: null,
    },
    metadata: {},
    status_strip: {
      total_events: 1,
      total_proofs: 1,
      active_failures: 0,
      lineage_count: 1,
      latest_anchor_batch_id: "b1",
      baseline_coverage: 1,
      latest_anchor_metadata: {
        anchor_mode: "solana-devnet",
        status: "failed",
        network: "solana-devnet",
        cluster: "devnet",
        error_message: "Solana devnet funding unavailable. Proof was generated, but transaction could not be submitted.",
      },
    },
    latest_proof_snapshot: {
      proof_id: "p1",
      status: "conformant",
      flags: 0,
      delta_detected: false,
      anchor_status: "failed",
    },
    angles_summary: [{ angle: "policy_integrity", status: "conformant", reason_code: "ok" }],
    recent_events: [],
    active_failures_list: [],
    pipeline_state: {
      raw_ingested: true,
      canonicalized: true,
      identity_resolved: true,
      baseline_resolved: true,
      angles_evaluated: true,
      proof_built: true,
      anchorable: true,
    },
  };
}

describe("ProofsOverview Solana devnet anchor failure", () => {
  beforeEach(() => {
    mockUseOverview.mockReturnValue({
      isLoading: false,
      error: null,
      data: baseOverview(),
    });
  });

  it("shows devnet funding/RPC explainer while latest proof status stays conformant", () => {
    wrap(
      <ProofsOverview
        subjectId="s1"
        demoMode
        sandboxTemplateId="qvac"
        onOpenProofsTab={() => {}}
        onOpenUserLogsTab={() => {}}
      />,
    );
    expect(screen.getByText(ANCHOR_DEVNET_FAILURE_EXPLAINER)).toBeInTheDocument();
    expect(screen.getAllByText("conformant").length).toBeGreaterThan(0);
    expect(screen.getAllByText("failed").length).toBeGreaterThan(0);
  });
});
