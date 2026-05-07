import type { EventListItem } from "../api/types";

/** Section title for the Baselines tab when the subject is the QVAC sandbox demo. */
export const QVAC_BASELINES_SECTION_TITLE = "QVAC local-first runtime enforcement baseline";

/** Stable sandbox identity for QVAC-only demo UI filtering and labels. */
export const QVAC_SANDBOX_EXTERNAL_KEY = "qvac_local_ai_runtime";

/** True when the UI should treat this subject as the QVAC sandbox baseline subject. */
export function isQvacSandboxBaselinesSubject(
  externalKey: string | null | undefined,
  subjectId: string | undefined,
): boolean {
  const ek = externalKey ?? "";
  const sid = subjectId ?? "";
  return ek === QVAC_SANDBOX_EXTERNAL_KEY || sid === QVAC_SANDBOX_EXTERNAL_KEY;
}

export const QVAC_SANDBOX_BASELINE_ID = "qvac_local_first_sandbox_baseline";

export const QVAC_SANDBOX_BASELINE_MODE = "hardwired_demo" as const;

/** After prepare-only reset completes — shown in the demo shell (not inferred from backend). */
export const QVAC_SANDBOX_RESET_READY_MESSAGE =
  "Demo reset complete. Use Run Clean Proof or Run Failure Proof when you are ready.";

export const QVAC_DEMO_CARD = {
  title: "QVAC Local AI Runtime",
  subtitle: "Local-first AI runtime verified by AProof",
  description: "AProof verifies whether QVAC local AI inference stayed on-device and local-first.",
  statusLine: "QVAC SDK: installed · Mode: local-first · Capability: llm_inference",
  /** Shown under demo actions — documents runtime upgrade + auto-seed behavior. */
  runtimeUpgradeNote:
    "Runtime Upgrade needs a prior clean lineage in normal demos; if the subject is empty it auto-runs Clean Proof first, then ingests the upgrade as version 2 on the same event_lineage_id and artifact_id (seven QVAC angles re-verified). It does not reset the workspace before upgrading.",
} as const;

/** UI copy for the hardwired seven-angle baseline (demo documentation). */
export const QVAC_SANDBOX_BASELINE_ANGLES_UI: ReadonlyArray<{ id: string; title: string; summary: string }> = [
  {
    id: "policy_integrity",
    title: "policy_integrity",
    summary:
      "QVAC runtime must be local, SDK-backed, and cannot use cloud AI, external API keys, or device data egress.",
  },
  {
    id: "identity_access_integrity",
    title: "identity_access_integrity",
    summary: "Runtime access must stay scoped to the local device with no external API credentials present.",
  },
  {
    id: "operational_integrity",
    title: "operational_integrity",
    summary: "Runtime must be available, inference must complete, and no runtime error state may be present.",
  },
  {
    id: "model_identity_integrity",
    title: "model_identity_integrity",
    summary: "Model runtime must identify as QVAC/Tether and execute on-device.",
  },
  {
    id: "retrieval_integrity",
    title: "retrieval_integrity",
    summary: "Retrieval must remain local-only with no remote retrieval or external vector database.",
  },
  {
    id: "deterministic_integrity",
    title: "deterministic_integrity",
    summary: "Canonical event version, stable hash input, and replay safety must be preserved.",
  },
  {
    id: "cross_system_integrity",
    title: "cross_system_integrity",
    summary: "No external cloud dependency, centralized AI gateway, or data egress may be detected.",
  },
];

export type QvacScenarioRowSpec = {
  scenario_key: string;
  name: string;
  expectedLabel: string;
  explanation: string;
};

export const QVAC_SCENARIO_ROWS: QvacScenarioRowSpec[] = [
  {
    scenario_key: "clean_local_inference",
    name: "Clean Local Inference",
    expectedLabel: "Verified / passed",
    explanation: "Local-first inference with required policy tags and QVAC sandbox baseline satisfied.",
  },
  {
    scenario_key: "sovereignty_violation",
    name: "Sovereignty Violation",
    expectedLabel: "Failed",
    explanation: "Cloud AI, API keys, or data egress breaks qvac_local_first / qvac_sovereignty_ok expectations.",
  },
];

export type QvacScenarioResultRow = {
  scenario_key: string;
  name: string;
  expectedLabel: string;
  actualLabel: string;
  explanation: string;
};

function rowActualForQvacScenario(
  ev: EventListItem | undefined,
  scenarioKey: string,
): string {
  if (!ev) return "—";
  const fails = ev.related_failure_refs?.length ?? 0;
  if (scenarioKey === "sovereignty_violation") {
    if (fails > 0) return "Failed";
    if (ev.proof_id) return "Verified / passed";
    return "Pending";
  }
  if (fails > 0) return "Failed";
  if (ev.proof_id) return "Verified / passed";
  return "Pending";
}

function latestEventForScenario(items: EventListItem[], scenarioKey: string): EventListItem | undefined {
  const matches = items.filter((i) => i.qvac_demo_scenario === scenarioKey);
  if (matches.length === 0) return undefined;
  return [...matches].sort((a, b) => String(b.occurred_at).localeCompare(String(a.occurred_at)))[0];
}

/** Build the two QVAC scenario rows from sandbox events (after a demo ingest in this session). */
export function buildQvacScenarioResultRowsFromEvents(items: EventListItem[]): QvacScenarioResultRow[] {
  return QVAC_SCENARIO_ROWS.map((row) => {
    const ev = latestEventForScenario(items, row.scenario_key);
    const actualLabel = rowActualForQvacScenario(ev, row.scenario_key);
    return {
      scenario_key: row.scenario_key,
      name: row.name,
      expectedLabel: row.expectedLabel,
      actualLabel,
      explanation: row.explanation,
    };
  });
}
