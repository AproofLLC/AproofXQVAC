import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AngleSummary } from "./api/types";
import { ProofsAngles } from "./app/components/proofs/ProofsAngles";
import { AUTO_ENABLED_ANGLES_BY_RAIL } from "./constants/rail-auto-enabled";

const mockUseAngles = vi.fn();
const mockBaselineDetail = vi.fn();

vi.mock("./hooks/useAngles", () => ({
  useAngles: (subjectId: string | undefined) => mockUseAngles(subjectId),
}));

vi.mock("./hooks/useUpdateBaselines", () => ({
  useUpdateBaselines: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("./hooks/useBaselineDetail", () => ({
  useBaselineDetail: (subjectId: string | undefined, angle: string, open: boolean) => mockBaselineDetail(subjectId, angle, open),
}));

function wrap(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

function buildGenericServiceBaselines(): AngleSummary[] {
  return [...AUTO_ENABLED_ANGLES_BY_RAIL.service].map((angle, i) => ({
    angle,
    enabled: true,
    required: i === 0 ? false : true,
    default_origin: "auto",
    config: {},
    baseline_present: true,
    baseline_summary: i === 0 ? "Angle enabled, optional" : "Required baseline",
    last_updated: null,
    baseline_version: 1,
    baseline_locked: false,
    evidence_sufficiency: "full",
    sources_state: "present" as const,
    metadata: {},
  }));
}

describe("ProofsAngles non-QVAC baselines", () => {
  beforeEach(() => {
    mockBaselineDetail.mockImplementation((_sid: string | undefined, _angle: string, open: boolean) => {
      if (!open) return { isLoading: false, error: null, data: null };
      return {
        isLoading: false,
        error: null,
        data: {
          angle: _angle ?? "",
          baseline_present: true,
          baseline_version: 1,
          evidence_sufficiency: "full",
          sources_state: "present",
          definition: {
            angle_control: { enabled: true, required: false, config: {}, default_origin: "auto" },
            rules: [],
          },
          baseline_rules: [],
          current_values: {},
          editable_fields: [],
          recent_violations: [],
          baseline_locked: false,
          version_history: [],
          metadata: {},
        },
      };
    });
    mockUseAngles.mockImplementation(() => ({
      data: { baselines: buildGenericServiceBaselines(), qvac_sandbox_baseline: undefined },
      isLoading: false,
      error: null,
      isError: false,
    }));
  });

  it("still uses generic technical panel with angle_control for non-QVAC subjects", () => {
    wrap(
      <ProofsAngles
        subjectId="sub-generic"
        subjectType="service"
        subjectExternalKey="some_other_runtime"
        readOnlyDemo
      />,
    );
    expect(screen.queryByText("QVAC local-first runtime enforcement baseline")).toBeNull();
    expect(screen.getByText("Active by default")).toBeInTheDocument();

    const techBtn = screen.getAllByRole("button", { name: /show technical details/i })[0]!;
    fireEvent.click(techBtn);
    expect(screen.getByText(/angle_control \(from definition\)/i)).toBeInTheDocument();
  });
});
