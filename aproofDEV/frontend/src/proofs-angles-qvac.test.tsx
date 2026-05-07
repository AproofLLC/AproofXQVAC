import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AngleSummary } from "./api/types";
import { ProofsAngles } from "./app/components/proofs/ProofsAngles";
import { ANGLE_LABELS } from "./constants/angle-display";
import {
  QVAC_SANDBOX_BASELINE_ID,
  QVAC_SANDBOX_BASELINE_MODE,
  QVAC_SANDBOX_BASELINE_ANGLES_UI,
  QVAC_SANDBOX_EXTERNAL_KEY,
} from "./constants/qvac-demo-ui";

const mockUseAngles = vi.fn();

vi.mock("./hooks/useAngles", () => ({
  useAngles: (subjectId: string | undefined) => mockUseAngles(subjectId),
}));

vi.mock("./hooks/useUpdateBaselines", () => ({
  useUpdateBaselines: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("./hooks/useBaselineDetail", () => ({
  useBaselineDetail: () => ({ isLoading: false, error: null, data: null }),
}));

function wrap(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

/** Mirrors `GET /subjects/:id/baselines` → `qvac_sandbox_baseline` (same shape as backend `QVAC_SANDBOX_BASELINE`). */
function buildQvacSandboxBaselineFromApi() {
  return {
    baseline_id: QVAC_SANDBOX_BASELINE_ID,
    enforcement_mode: QVAC_SANDBOX_BASELINE_MODE,
    subject_external_key: QVAC_SANDBOX_EXTERNAL_KEY,
    environment: "sandbox",
    angles: {
      policy_integrity: {
        required_tags: ["qvac_local_first", "qvac_sovereignty_ok"],
        requires: {
          model_runtime: "qvac",
          qvac_sdk: true,
          execution_mode: "local",
          cloud_ai_used: false,
          api_key_used: false,
          data_left_device: false,
        },
      },
      identity_access_integrity: {
        requires: {
          device_runtime: "sandbox_local_runtime",
          runtime_access_scope: "local_device",
          external_api_credentials_present: false,
        },
      },
      operational_integrity: {
        requires: {
          runtime_state: "available",
          inference_completed: true,
          error_state: false,
        },
      },
      model_identity_integrity: {
        requires: {
          model_runtime: "qvac",
          model_provider: "tether_qvac",
          model_execution_target: "on_device",
        },
      },
      retrieval_integrity: {
        requires: {
          retrieval_mode: "local_only",
          remote_retrieval_used: false,
          external_vector_db_used: false,
        },
      },
      deterministic_integrity: {
        requires: {
          canonical_event_version: "aproof_qvac_sandbox_v1",
          hash_input_stable: true,
          replay_safe: true,
        },
      },
      cross_system_integrity: {
        requires: {
          external_cloud_dependency: false,
          centralized_ai_gateway_used: false,
          data_egress_detected: false,
        },
      },
    },
  };
}

function buildMockQvacBaselines(): AngleSummary[] {
  const env = buildQvacSandboxBaselineFromApi();
  return QVAC_SANDBOX_BASELINE_ANGLES_UI.map((a) => {
    const specRaw = env.angles[a.id as keyof typeof env.angles];
    const qvacAnglePlain = JSON.parse(JSON.stringify(specRaw)) as Record<string, unknown>;
    return {
      angle: a.id,
      enabled: true,
      required: true,
      default_origin: "auto",
      config: {},
      baseline_present: true,
      baseline_summary: "QVAC hardwired sandbox baseline active",
      last_updated: null,
      baseline_version: 1,
      baseline_locked: false,
      evidence_sufficiency: "full",
      sources_state: "present",
      metadata: {
        baseline_id: QVAC_SANDBOX_BASELINE_ID,
        enforcement_mode: QVAC_SANDBOX_BASELINE_MODE,
        subject_external_key: QVAC_SANDBOX_EXTERNAL_KEY,
        environment: "sandbox",
        qvac_angle_definition: qvacAnglePlain,
      },
    };
  });
}

describe("ProofsAngles QVAC sandbox baselines tab", () => {
  beforeEach(() => {
    mockUseAngles.mockImplementation(() => ({
      data: {
        baselines: buildMockQvacBaselines(),
        qvac_sandbox_baseline: buildQvacSandboxBaselineFromApi(),
      },
      isLoading: false,
      error: null,
      isError: false,
    }));
  });

  it("renders hardwired baseline id, mode, seven angles, policy tags, and not generic optional service copy", () => {
    const { container } = wrap(
      <ProofsAngles
        subjectId="sub-1"
        subjectType="service"
        subjectExternalKey={QVAC_SANDBOX_EXTERNAL_KEY}
        readOnlyDemo
      />,
    );
    expect(container.textContent).toContain(QVAC_SANDBOX_BASELINE_ID);
    expect(container.textContent).toContain(QVAC_SANDBOX_BASELINE_MODE);
    for (const a of QVAC_SANDBOX_BASELINE_ANGLES_UI) {
      expect(screen.getByText(ANGLE_LABELS[a.id]!.title)).toBeInTheDocument();
    }
    expect(
      screen.getAllByText(/Current baseline summary: QVAC hardwired sandbox baseline active/i),
    ).toHaveLength(1);
    expect(screen.queryByText(/Angle enabled, optional/i)).toBeNull();
    expect(screen.getByText("qvac_sovereignty_ok")).toBeInTheDocument();
    expect(screen.getByText("qvac_local_first")).toBeInTheDocument();
    expect(screen.queryByText(/QVAC hardwired baseline angle spec was not returned/i)).toBeNull();
    expect(container.textContent?.toLowerCase().includes("required:false")).toBe(false);
    expect(container.textContent?.includes("default_origin:auto")).toBe(false);
    expect(container.textContent?.toLowerCase().includes("angle_control")).toBe(false);
    expect(screen.queryByText(/optional slot/i)).toBeNull();
    expect(screen.getAllByText("Required fields").length).toBe(7);
  });

  it("uses hardwired fallback when API omits baselines and envelope (demo resilience)", () => {
    mockUseAngles.mockImplementation(() => ({
      data: {
        baselines: [],
        qvac_sandbox_baseline: undefined,
      },
      isLoading: false,
      error: null,
      isError: false,
    }));
    const { container } = wrap(
      <ProofsAngles
        subjectId="sub-1"
        subjectType="service"
        subjectExternalKey={QVAC_SANDBOX_EXTERNAL_KEY}
        readOnlyDemo
      />,
    );
    for (const a of QVAC_SANDBOX_BASELINE_ANGLES_UI) {
      expect(screen.getByText(ANGLE_LABELS[a.id]!.title)).toBeInTheDocument();
    }
    expect(container.textContent).toContain(QVAC_SANDBOX_BASELINE_ID);
    expect(
      screen.getAllByText(/Current baseline summary: QVAC hardwired sandbox baseline active/i),
    ).toHaveLength(1);
    expect(screen.queryByText(/QVAC hardwired baseline angle spec was not returned/i)).toBeNull();
    expect(screen.getAllByText("Required fields").length).toBe(7);
  });

  it("technical panel uses QVAC hardwired definition, not generic angle_control or empty rules as primary content", () => {
    wrap(
      <ProofsAngles
        subjectId="sub-1"
        subjectType="service"
        subjectExternalKey={QVAC_SANDBOX_EXTERNAL_KEY}
        readOnlyDemo
      />,
    );
    const techBtn = screen.getAllByRole("button", { name: /show technical details/i })[0]!;
    fireEvent.click(techBtn);
    expect(screen.getAllByText("QVAC Hardwired Baseline Definition").length).toBeGreaterThan(0);
    expect(screen.queryByText(/angle_control \(from definition\)/i)).toBeNull();
    expect(screen.queryByText(/definition \(full\)/i)).toBeNull();
    expect(screen.queryByText(/baseline_rules/i)).toBeNull();
    expect(screen.getAllByText("model_runtime").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^qvac$/).length).toBeGreaterThan(0);
  });
});
