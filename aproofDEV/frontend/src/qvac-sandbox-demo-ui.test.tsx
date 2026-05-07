import type { ReactElement } from "react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FailureDetail } from "./api/types";
import { DemoControls } from "./app/components/proofs/DemoControls";
import { FailureDetailBody } from "./app/components/proofs/ProofsFailures";
import { buildQvacScenarioResultRowsFromEvents } from "./constants/qvac-demo-ui";
import type { EventListItem } from "./api/types";

const __dirname = dirname(fileURLToPath(import.meta.url));

function readUtf8(rel: string): string {
  return readFileSync(join(__dirname, rel), "utf8");
}

function wrap(ui: ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("QVAC sandbox demo UI", () => {
  it("Proofs shell source does not mount QVAC scenario results table", () => {
    const proofsSrc = readUtf8("app/pages/Proofs.tsx");
    expect(proofsSrc).not.toMatch(/QvacScenarioResultsPanel/);
    expect(proofsSrc).not.toMatch(/qvac-scenario-results/);
  });

  it("demo subject strip uses sandbox label when in demo mode", () => {
    const proofsSrc = readUtf8("app/pages/Proofs.tsx");
    expect(proofsSrc).toMatch(/isDemo\s*\?\s*(\n\s*)?"sandbox"/);
  });

  it("overview hero source avoids visible runtime-upgrade marketing copy", () => {
    const overviewSrc = readUtf8("app/components/proofs/ProofsOverview.tsx");
    expect(overviewSrc).not.toMatch(/runtime upgrade scenarios/i);
  });

  it("QVAC dock stays outside scroll region (source): demo controls precede tab scroll container", () => {
    const proofsSrc = readUtf8("app/pages/Proofs.tsx");
    const scrollIdx = proofsSrc.indexOf("overflow-y-auto");
    const dockIdx = proofsSrc.indexOf("<DemoControls");
    expect(scrollIdx).toBeGreaterThan(-1);
    expect(dockIdx).toBeGreaterThan(-1);
    expect(dockIdx).toBeLessThan(scrollIdx);
  });

  it("Proofs demo strip does not mount removed QVAC Sandbox Baseline overview card", () => {
    const proofsSrc = readUtf8("app/pages/Proofs.tsx");
    expect(proofsSrc).not.toMatch(/QvacSandboxBaselineCard/);
    expect(proofsSrc).not.toMatch(/QVAC Sandbox Baseline/);
  });

  it("renders QVAC demo card title, demo controls, and status line", () => {
    wrap(
      <DemoControls
        runCleanProof={() => {}}
        runFailureProof={() => {}}
        runRuntimeUpgrade={() => {}}
        runResetDemo={() => {}}
        busy={false}
        pendingKey={null}
      />,
    );
    expect(screen.getByRole("heading", { name: /QVAC Local AI Runtime/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Run Clean Proof$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Run Failure Proof$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Runtime Upgrade$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Reset Demo$/i })).toBeInTheDocument();
    expect(screen.getByText(/QVAC SDK: installed/i)).toBeInTheDocument();
    expect(screen.getByText(/Local-first AI runtime verified by AProof/i)).toBeInTheDocument();
    expect(screen.getByText(/auto-runs Clean Proof first/i)).toBeInTheDocument();
  });

  it("does not show removed legacy bundle demo buttons", () => {
    wrap(
      <DemoControls
        runCleanProof={() => {}}
        runFailureProof={() => {}}
        runRuntimeUpgrade={() => {}}
        runResetDemo={() => {}}
        busy={false}
        pendingKey={null}
      />,
    );
    expect(screen.queryByRole("button", { name: /Run QVAC Sandbox Demo/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Run Full Demo/i })).toBeNull();
  });

  it("does not surface legacy multi-rail sandbox marketing copy in the controls card", () => {
    wrap(
      <DemoControls runCleanProof={() => {}} runFailureProof={() => {}} runRuntimeUpgrade={() => {}} runResetDemo={() => {}} busy={false} pendingKey={null} />,
    );
    expect(screen.queryByText(/demo_all_rails/i)).toBeNull();
    expect(screen.queryByText(/clean_first_proof/i)).toBeNull();
    expect(screen.queryByText(/multi-subject demo/i)).toBeNull();
    expect(screen.queryByText(/clean first proof/i)).toBeNull();
    expect(screen.queryByText(/service demo/i)).toBeNull();
    expect(screen.queryByText(/model demo/i)).toBeNull();
    expect(screen.queryByText(/agent demo/i)).toBeNull();
  });

  it("shows Running… while clean proof is pending", () => {
    wrap(
      <DemoControls
        runCleanProof={() => {}}
        runFailureProof={() => {}}
        runRuntimeUpgrade={() => {}}
        runResetDemo={() => {}}
        busy
        pendingKey={{ mode: "qvac_sandbox", demo_action: "clean_proof" }}
      />,
    );
    expect(screen.getByRole("button", { name: /^Running…$/ })).toBeInTheDocument();
  });

  it("shows Resetting… while prepare-only reset is pending", () => {
    wrap(
      <DemoControls
        runCleanProof={() => {}}
        runFailureProof={() => {}}
        runRuntimeUpgrade={() => {}}
        runResetDemo={() => {}}
        busy
        pendingKey={{ mode: "qvac_sandbox", demo_action: "prepare_only" }}
      />,
    );
    expect(screen.getByRole("button", { name: /^Resetting…$/ })).toBeInTheDocument();
  });

  it("buildQvacScenarioResultRowsFromEvents maps public sandbox scenarios only (no table in UI)", () => {
    const mockEvents: EventListItem[] = [
      {
        event_id: "e1",
        raw_event_id: "r1",
        artifact_id: "a",
        event_lineage_id: "l",
        lineage_id: "l",
        version: 1,
        source_type: "qvac_inference_completed",
        canonical_event_type: "action_completed",
        timestamp: "2026-01-01T00:00:00.000Z",
        occurred_at: "2026-01-01T00:00:00.000Z",
        proof_id: "p1",
        related_failure_refs: [],
        qvac_demo_scenario: "clean_local_inference",
      },
      {
        event_id: "e2",
        raw_event_id: "r2",
        artifact_id: "a",
        event_lineage_id: "l",
        lineage_id: "l",
        version: 2,
        source_type: "qvac_inference_completed",
        canonical_event_type: "action_completed",
        timestamp: "2026-01-01T00:00:01.000Z",
        occurred_at: "2026-01-01T00:00:01.000Z",
        proof_id: "p2",
        related_failure_refs: [{ failure_id: "f1", angle: "policy_integrity", reason_code: "x" }],
        qvac_demo_scenario: "sovereignty_violation",
      },
      {
        event_id: "e3",
        raw_event_id: "r3",
        artifact_id: "a",
        event_lineage_id: "l",
        lineage_id: "l",
        version: 3,
        source_type: "qvac_runtime_upgraded",
        canonical_event_type: "deployment_changed",
        timestamp: "2026-01-01T00:00:02.000Z",
        occurred_at: "2026-01-01T00:00:02.000Z",
        proof_id: "p3",
        related_failure_refs: [],
        qvac_demo_scenario: "runtime_upgrade_internal",
      },
    ];
    const rows = buildQvacScenarioResultRowsFromEvents(mockEvents);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.scenario_key)).toEqual(["clean_local_inference", "sovereignty_violation"]);
  });

  it("surfaces QVAC sovereignty failure copy in failure detail", () => {
    const d: FailureDetail = {
      failure_id: "f1",
      proof_id: "p1",
      subject_id: null,
      created_at: "2026-01-01T00:00:00.000Z",
      angle: "policy_integrity",
      severity: "high",
      reason_code: "POLICY_FAIL",
      expected_baseline: null,
      actual_observed: null,
      failure_overview: {
        angle: "policy_integrity",
        step: "evaluate",
        reason_code: "POLICY_FAIL",
        detail: "QVAC local-first sovereignty violation detected: cloud AI, API keys, or data egress.",
      },
    };
    wrap(<FailureDetailBody d={d} />);
    expect(screen.getAllByText(/QVAC local-first sovereignty violation detected/i).length).toBeGreaterThanOrEqual(1);
  });
});
