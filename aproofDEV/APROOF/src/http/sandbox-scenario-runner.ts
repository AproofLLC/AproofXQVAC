import { and, eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import {
  cleanAgentPolicyCheckedPayload,
  cleanEndpointPolicyCheckedPayload,
  cleanModelPolicyCheckedPayload,
  cleanServicePolicyCheckedPayload,
  cleanSystemControlPayload,
  demoFailurePayloadForRail,
  demoVersionBumpSecondPayloadForRail,
} from "../demo/demo-clean-payloads.js";
import { applySandboxRailBaselineShapes } from "../demo/sandbox-rail-baseline-shapes.js";
import { processEvent, type ProcessEventSuccess } from "../pipeline/process-event.js";
import { baselines, canonicalEvents, failureLocatorRecords, mappingRules, subjects } from "../db/schema/index.js";
import type { PostEventBody } from "./events-schema.js";
import type { RailType } from "../protocol/angle-applicability.js";
import type { AngleName } from "../product/product-proof.js";
import { APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY, createSubject } from "./subject-service.js";
import { sandboxScopedUuid } from "./sandbox-deterministic-uuid.js";
import { runSandboxAnchorCoordinatorSerialized } from "../anchor/sandbox-anchor-serialized.js";
import { shouldAwaitSandboxIngestAnchorCoordinator } from "../anchor/anchor-coordinator-blocking.js";
import {
  QVAC_SANDBOX_DISPLAY_NAME,
  QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY,
  QVAC_SANDBOX_TEMPLATE,
  qvacSandboxSubjectInternalId,
} from "../qvac/qvac-sandbox-constants.js";
import { evaluateQvacSandboxBaseline } from "../qvac/qvac-sandbox-baseline.js";
import { qvacScenarioPresentationFields } from "../qvac/qvac-scenarios.js";

/** Thrown during QVAC /sandbox/reset so the HTTP layer can return `QVAC_SANDBOX_RESET_FAILED` with `stage`. */
export class QvacResetError extends Error {
  constructor(
    public readonly stage: string,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "QvacResetError";
  }
}

export const QVAC_SANDBOX_SUBJECT_ID = QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY;
export { QVAC_SANDBOX_DISPLAY_NAME, QVAC_SANDBOX_TEMPLATE, qvacSandboxSubjectInternalId };

export const SANDBOX_SCENARIO_TEMPLATES = [
  QVAC_SANDBOX_TEMPLATE,
  "clean_first_proof",
  "mixed_pass_fail",
  "baseline_gap",
  "identity_mismatch",
  "policy_violation",
  "lineage_version_bump",
  /** Model rail + real `cleanModelPolicyCheckedPayload` through normal ingest. */
  "governed_model_response",
  /** Five real subjects (all rails) in one testnet environment; primary entry for Demo Mode. */
  "demo_all_rails",
] as const;

export type SandboxScenarioTemplate = (typeof SANDBOX_SCENARIO_TEMPLATES)[number];

export function isSandboxScenarioTemplate(v: string): v is SandboxScenarioTemplate {
  return (SANDBOX_SCENARIO_TEMPLATES as readonly string[]).includes(v);
}

/** Rails seeded for `demo_all_rails`, in product display order. */
export const DEMO_SUBJECT_RAIL_ORDER: readonly RailType[] = [
  "model",
  "agent",
  "service",
  "endpoint",
  "system",
];

export type DemoSandboxAction = "clean_proof" | "failure" | "version_update";

export type SandboxBootstrapResult = {
  template: SandboxScenarioTemplate;
  primary_subject_id: string;
  subject_ids: string[];
  /** Present for `demo_all_rails` (full or targeted replay). */
  subject_ids_by_rail?: Record<string, string>;
  /** Primary policy proof id from the latest QVAC targeted ingest (UI selects this row). */
  qvac_demo_primary_proof_id?: string;
  /** Last QVAC targeted ingest wire action (when template is qvac_sandbox_demo). */
  qvac_demo_action?: "clean_proof" | "failure_proof" | "runtime_upgrade";
  qvac_scenario_label?: string;
};

const DEFAULT_SOURCE = APROOF_DEFAULT_INGEST_SOURCE_TYPE_KEY;

const DEMO_TEMPLATE: SandboxScenarioTemplate = "demo_all_rails";
const QVAC_INFERENCE_SOURCE = "qvac_inference_completed";
const QVAC_RUNTIME_UPGRADE_SOURCE = "qvac_runtime_upgraded";

/** Top-level fields for the hardwired QVAC seven-angle sandbox baseline (demo clarity). */
const QVAC_SANDBOX_CLEAN_FLAT: Record<string, unknown> = {
  model_runtime: "qvac",
  qvac_sdk: true,
  execution_mode: "local",
  capability: "llm_inference",
  cloud_ai_used: false,
  api_key_used: false,
  data_left_device: false,
  device_runtime: "sandbox_local_runtime",
  runtime_access_scope: "local_device",
  external_api_credentials_present: false,
  runtime_state: "available",
  inference_completed: true,
  error_state: false,
  model_provider: "tether_qvac",
  model_execution_target: "on_device",
  retrieval_mode: "local_only",
  remote_retrieval_used: false,
  external_vector_db_used: false,
  canonical_event_version: "aproof_qvac_sandbox_v1",
  hash_input_stable: true,
  replay_safe: true,
  external_cloud_dependency: false,
  centralized_ai_gateway_used: false,
  data_egress_detected: false,
};

const QVAC_SANDBOX_FAILURE_FLAT: Record<string, unknown> = {
  model_runtime: "qvac",
  qvac_sdk: true,
  execution_mode: "local",
  capability: "llm_inference",
  cloud_ai_used: true,
  api_key_used: true,
  data_left_device: true,
  device_runtime: "sandbox_local_runtime",
  runtime_access_scope: "local_device",
  external_api_credentials_present: true,
  runtime_state: "available",
  inference_completed: true,
  error_state: false,
  model_provider: "tether_qvac",
  model_execution_target: "on_device",
  retrieval_mode: "local_only",
  remote_retrieval_used: true,
  external_vector_db_used: true,
  canonical_event_version: "aproof_qvac_sandbox_v1",
  hash_input_stable: true,
  replay_safe: true,
  external_cloud_dependency: true,
  centralized_ai_gateway_used: true,
  data_egress_detected: true,
};

function demoSubjectPart(rail: RailType): string {
  return `subject-${rail}`;
}

export function demoSandboxSubjectId(environmentId: string, rail: RailType): string {
  return sandboxScopedUuid(environmentId, DEMO_TEMPLATE, demoSubjectPart(rail));
}

function baseTime(iso: string): Date {
  return new Date(iso);
}

function eventBody(
  organizationId: string,
  environmentId: string,
  subjectId: string,
  traceId: string,
  occurredAtIso: string,
  payload: Record<string, unknown>,
  opts?: { event_lineage_id?: string; event_version?: number; source_type_key?: string; artifact_id?: string },
): PostEventBody {
  return {
    organization_id: organizationId,
    environment_id: environmentId,
    subject_id: subjectId,
    source_type_key: opts?.source_type_key ?? DEFAULT_SOURCE,
    ...(opts?.artifact_id ? { artifact_id: opts.artifact_id } : {}),
    trace_id: traceId,
    occurred_at: baseTime(occurredAtIso),
    payload,
    ...(opts?.event_lineage_id ? { event_lineage_id: opts.event_lineage_id } : {}),
    ...(opts?.event_version !== undefined ? { event_version: opts.event_version } : {}),
  };
}

function primaryProofIdFromProcess(success: ProcessEventSuccess): string | null {
  const policy = success.proof_units.find((u) => u.angle === "policy_integrity");
  return policy?.proof_id ?? success.proof_units[0]?.proof_id ?? null;
}

async function ingest(db: Db, body: PostEventBody, qvacLog?: (msg: string) => void): Promise<ProcessEventSuccess> {
  qvacLog?.("processEvent start");
  let r: ProcessEventSuccess;
  try {
    const result = await processEvent(db, body);
    if (!result.ok) {
      const msg = `sandbox ingest failed: ${result.reason}`;
      if (qvacLog) throw new QvacResetError("process_event", msg);
      throw new Error(msg);
    }
    r = result;
  } catch (e) {
    if (qvacLog) {
      if (e instanceof QvacResetError) throw e;
      throw new QvacResetError("process_event", e instanceof Error ? e.message : String(e), { cause: e });
    }
    throw e;
  }
  qvacLog?.("processEvent ok");
  qvacLog?.("proof_persistence ok");
  qvacLog?.("anchor start");
  try {
    const p = runSandboxAnchorCoordinatorSerialized(db, {
      subjectId: body.subject_id,
      organizationId: body.organization_id,
      environmentId: body.environment_id,
    });
    if (shouldAwaitSandboxIngestAnchorCoordinator()) {
      await p;
      qvacLog?.("anchor ok");
    } else {
      void p.catch((anchorErr) => {
        const msg = anchorErr instanceof Error ? anchorErr.message : String(anchorErr);
        console.warn("[sandbox] anchor coordinator failed (non-fatal; proof already persisted)", msg);
      });
      qvacLog?.("anchor scheduled (non-blocking)");
    }
  } catch (anchorErr) {
    qvacLog?.("anchor failed");
    const msg = anchorErr instanceof Error ? anchorErr.message : String(anchorErr);
    console.warn("[sandbox] anchor coordinator failed (non-fatal; proof already persisted)", msg);
  }
  return r;
}

/** QVAC-only: attach hardwired baseline evaluation context; proof outcome still from processEvent. */
async function ingestQvac(db: Db, body: PostEventBody, qvacLog?: (msg: string) => void): Promise<ProcessEventSuccess> {
  qvacLog?.("qvac_payload_build");
  const raw = body.payload as Record<string, unknown>;
  qvacLog?.("qvac_baseline_context");
  const evaluation = evaluateQvacSandboxBaseline(raw);
  const payload = {
    ...raw,
    qvac_sandbox_baseline_context: {
      baseline_id: evaluation.baseline_id,
      enforcement_mode: evaluation.enforcement_mode,
      passed: evaluation.passed,
      failed_angles: evaluation.failed_angles,
      failure_message: evaluation.failure_message,
      angle_results: evaluation.angle_results,
    },
  };
  qvacLog?.("baseline context ok");
  return ingest(db, { ...body, payload }, qvacLog);
}

async function nextTargetedDemoSequence(
  db: Db,
  params: { organizationId: string; environmentId: string; subjectId: string },
): Promise<number> {
  const rows = await db
    .select({ eventId: canonicalEvents.eventId })
    .from(canonicalEvents)
    .where(
      and(
        eq(canonicalEvents.organizationId, params.organizationId),
        eq(canonicalEvents.environmentId, params.environmentId),
        eq(canonicalEvents.subjectId, params.subjectId),
      ),
    );
  return rows.length + 1;
}

/** Wall-clock time for demo ingests so the UI shows “now” (ordering uses `ordinalSeconds` for multi-event scenarios). */
function demoLiveOccurredAtIso(ordinalSeconds = 0): string {
  return new Date(Date.now() + ordinalSeconds * 1000).toISOString();
}

function cleanPayloadForRail(rail: RailType): Record<string, unknown> {
  switch (rail) {
    case "model":
      return cleanModelPolicyCheckedPayload();
    case "agent":
      return cleanAgentPolicyCheckedPayload();
    case "service":
      return cleanServicePolicyCheckedPayload();
    case "endpoint":
      return cleanEndpointPolicyCheckedPayload();
    case "system":
    default:
      return cleanSystemControlPayload();
  }
}

function buildDemoAllRailsBootstrap(environmentId: string): SandboxBootstrapResult {
  const subject_ids_by_rail: Record<string, string> = {};
  for (const rail of DEMO_SUBJECT_RAIL_ORDER) {
    subject_ids_by_rail[rail] = demoSandboxSubjectId(environmentId, rail);
  }
  return {
    template: DEMO_TEMPLATE,
    primary_subject_id: subject_ids_by_rail.model!,
    subject_ids: DEMO_SUBJECT_RAIL_ORDER.map((r) => subject_ids_by_rail[r]!),
    subject_ids_by_rail,
  };
}

function buildQvacBootstrap(
  environmentId: string,
  primaryProofId?: string | null,
  lastScenario?: { qvac_demo_action: "clean_proof" | "failure_proof" | "runtime_upgrade"; qvac_scenario_label: string },
): SandboxBootstrapResult {
  const subjectId = qvacSandboxSubjectInternalId(environmentId);
  const out: SandboxBootstrapResult = {
    template: QVAC_SANDBOX_TEMPLATE,
    primary_subject_id: subjectId,
    subject_ids: [subjectId],
  };
  if (primaryProofId) {
    out.qvac_demo_primary_proof_id = primaryProofId;
  }
  if (lastScenario) {
    out.qvac_demo_action = lastScenario.qvac_demo_action;
    out.qvac_scenario_label = lastScenario.qvac_scenario_label;
  }
  return out;
}

async function ensureQvacMappings(db: Db, organizationId: string, environmentId: string): Promise<void> {
  for (const [sourceTypeKey, canonicalEventType] of [
    [QVAC_INFERENCE_SOURCE, "action_completed"],
    [QVAC_RUNTIME_UPGRADE_SOURCE, "deployment_changed"],
  ] as const) {
    await db
      .insert(mappingRules)
      .values({
        organizationId,
        environmentId,
        sourceTypeKey,
        canonicalEventType,
        isActive: true,
      })
      .onConflictDoNothing({
        target: [mappingRules.organizationId, mappingRules.environmentId, mappingRules.sourceTypeKey],
      });
  }
}

async function applyQvacSandboxBaselineShapes(
  db: Db,
  params: { organizationId: string; environmentId: string; subjectId: string },
): Promise<void> {
  const qvacDefinitions: Record<AngleName, Record<string, unknown>> = {
    policy_integrity: {
      type: "policy_integrity_v1",
      required_tags: ["qvac_local_first", "qvac_sovereignty_ok"],
    },
    identity_access_integrity: {
      type: "identity_access_integrity_v1",
      required_scopes: [],
      expected_tenant_id: null,
      require_access_log: false,
    },
    operational_integrity: {
      type: "operational_integrity_v1",
      expected_status: "success",
      max_latency_ms: 2000,
      require_no_runtime_error: true,
    },
    model_identity_integrity: {
      type: "model_identity_integrity_v1",
      expected_model: "qvac",
      require_exact_match: true,
    },
    retrieval_integrity: {
      type: "retrieval_integrity_v1",
      expected_sources: ["sandbox_local_runtime"],
      min_sources: 1,
    },
    deterministic_integrity: {
      type: "deterministic_integrity_v1",
      expected_digest: "qvac-local-first-runtime",
      algorithm: "sha256",
      require_exact_match: true,
    },
    cross_system_integrity: {
      type: "cross_system_integrity_v1",
      expected_systems: ["sandbox_local_runtime"],
      require_all_systems: true,
    },
  };
  for (const angle of Object.keys(qvacDefinitions) as AngleName[]) {
    const definition = qvacDefinitions[angle];
    await db
      .update(baselines)
      .set({
        definition: {
          ...definition,
          angle_control: { enabled: true, required: true, default_origin: "auto", config: {} },
          rules: [],
        },
        effectiveFrom: new Date("1970-01-01T00:00:00.000Z"),
      })
      .where(
        and(
          eq(baselines.organizationId, params.organizationId),
          eq(baselines.environmentId, params.environmentId),
          eq(baselines.subjectId, params.subjectId),
          eq(baselines.angle, angle),
        ),
      );
  }
}

/** Prepares QVAC sandbox subject + baselines + mappings without ingesting demo events (empty workspace). */
export async function prepareQvacSandboxDemoWorkspace(
  db: Db,
  organizationId: string,
  environmentId: string,
): Promise<string> {
  return seedQvacSandboxSubject(db, organizationId, environmentId);
}

async function seedQvacSandboxSubject(
  db: Db,
  organizationId: string,
  environmentId: string,
): Promise<string> {
  const subjectId = qvacSandboxSubjectInternalId(environmentId);
  const existing = await db
    .select({ id: subjects.id })
    .from(subjects)
    .where(
      and(
        eq(subjects.id, subjectId),
        eq(subjects.organizationId, organizationId),
        eq(subjects.environmentId, environmentId),
      ),
    )
    .limit(1);
  if (existing.length === 0) {
    await createSubject(db, {
      organizationId,
      environmentId,
      railType: "service",
      subjectId,
      externalKey: QVAC_SANDBOX_SUBJECT_ID,
    });
  }
  await applySandboxRailBaselineShapes(db, {
    organizationId,
    environmentId,
    subjectId,
    rail: "service",
  });
  await applyQvacSandboxBaselineShapes(db, { organizationId, environmentId, subjectId });
  await ensureQvacMappings(db, organizationId, environmentId);
  return subjectId;
}

type QvacSovereigntyScalars = {
  cloud_ai_used: boolean;
  api_key_used: boolean;
  data_left_device: boolean;
  execution_mode: string;
  model_runtime: string;
  qvac_sdk: boolean;
};

/** Derives policy tags from QVAC payload scalars so policy_integrity enforces local-first invariants. */
export function qvacSovereigntyPolicyTags(p: QvacSovereigntyScalars): string[] {
  const localFirst =
    !p.cloud_ai_used &&
    !p.api_key_used &&
    !p.data_left_device &&
    p.execution_mode === "local" &&
    p.model_runtime === "qvac" &&
    p.qvac_sdk === true;
  if (localFirst) return ["qvac_local_first", "qvac_sovereignty_ok"];
  const tags: string[] = [];
  if (p.cloud_ai_used) tags.push("cloud_ai_used");
  if (p.api_key_used) tags.push("api_key_used");
  if (p.data_left_device) tags.push("data_left_device");
  if (tags.length === 0) tags.push("qvac_sovereignty_breach");
  return tags;
}

function qvacProofFieldsFromScalars(scalars: QvacSovereigntyScalars): Record<string, unknown> {
  return {
    host: "qvac_local_ai_runtime",
    policy: {
      tags: qvacSovereigntyPolicyTags(scalars),
      rule: "qvac_local_first_sovereignty",
    },
    identity_access: {
      principal_id: "qvac_local_runtime",
      principal_type: "service",
      granted_scopes: [],
      token_valid: true,
      token_expired: false,
      access_log_present: true,
    },
    operational: { execution_status: "success", latency_ms: 64, runtime_error: null },
    model_identity: { observed_model: "qvac" },
    retrieval: { retrieved_sources: ["sandbox_local_runtime"] },
    deterministic: { observed_digest: "qvac-local-first-runtime" },
    cross_system: { observed_systems: ["sandbox_local_runtime"] },
  };
}

function cleanQvacInferencePayload(): Record<string, unknown> {
  const scalars: QvacSovereigntyScalars = {
    model_runtime: "qvac",
    qvac_sdk: true,
    execution_mode: "local",
    cloud_ai_used: false,
    api_key_used: false,
    data_left_device: false,
  };
  return {
    ...QVAC_SANDBOX_CLEAN_FLAT,
    qvac_demo_scenario: "clean_local_inference",
    event_type: QVAC_INFERENCE_SOURCE,
    ...qvacScenarioPresentationFields("clean_proof"),
    ...qvacProofFieldsFromScalars(scalars),
  };
}

function qvacSovereigntyViolationPayload(): Record<string, unknown> {
  const scalars: QvacSovereigntyScalars = {
    model_runtime: "qvac",
    qvac_sdk: true,
    execution_mode: "local",
    cloud_ai_used: true,
    api_key_used: true,
    data_left_device: true,
  };
  return {
    ...QVAC_SANDBOX_FAILURE_FLAT,
    qvac_demo_scenario: "sovereignty_violation",
    event_type: QVAC_INFERENCE_SOURCE,
    ...qvacScenarioPresentationFields("failure_proof"),
    ...qvacProofFieldsFromScalars(scalars),
    identity_access: {
      principal_id: "qvac_local_runtime",
      principal_type: "api_key",
      granted_scopes: [],
      token_valid: false,
      token_expired: false,
      access_log_present: true,
    },
    retrieval: { retrieved_sources: ["remote_vector_catalog"] },
    cross_system: { observed_systems: ["external_ai_gateway"] },
  };
}

function qvacRuntimeUpgradePayload(previousEventVersion: number): Record<string, unknown> {
  const scalars: QvacSovereigntyScalars = {
    model_runtime: "qvac",
    qvac_sdk: true,
    execution_mode: "local",
    cloud_ai_used: false,
    api_key_used: false,
    data_left_device: false,
  };
  return {
    ...QVAC_SANDBOX_CLEAN_FLAT,
    previous_runtime_version: "0.1.0",
    new_runtime_version: "0.2.0",
    capability_added: "embeddings",
    qvac_demo_scenario: "runtime_upgrade_internal",
    event_type: QVAC_RUNTIME_UPGRADE_SOURCE,
    qvac_previous_event_version: previousEventVersion,
    ...qvacScenarioPresentationFields("runtime_upgrade"),
    ...qvacProofFieldsFromScalars(scalars),
  };
}

async function labelQvacSovereigntyFailure(db: Db, eventId: string): Promise<void> {
  const detail =
    "QVAC local-first sovereignty violation detected: cloud AI, API key usage, or data leaving the device was observed.";
  await db
    .update(failureLocatorRecords)
    .set({
      detail,
      failureZone: "qvac_local_first_policy",
      host: QVAC_SANDBOX_SUBJECT_ID,
    })
    .where(
      and(eq(failureLocatorRecords.eventId, eventId), eq(failureLocatorRecords.angle, "policy_integrity")),
    );
}

async function runQvacSandboxDemo(
  db: Db,
  organizationId: string,
  environmentId: string,
  qvacLog?: (msg: string) => void,
): Promise<SandboxBootstrapResult> {
  qvacLog?.("subject resolution start");
  let subjectId: string;
  try {
    subjectId = await seedQvacSandboxSubject(db, organizationId, environmentId);
  } catch (e) {
    throw new QvacResetError(
      "qvac_subject_resolution",
      e instanceof Error ? e.message : String(e),
      { cause: e },
    );
  }
  qvacLog?.("subject ok");
  const lineageId = sandboxScopedUuid(environmentId, QVAC_SANDBOX_TEMPLATE, "qvac-runtime-lineage");
  const artifactId = sandboxScopedUuid(environmentId, QVAC_SANDBOX_TEMPLATE, "qvac-runtime-artifact");
  await ingestQvac(
    db,
    eventBody(
      organizationId,
      environmentId,
      subjectId,
      "sb-qvac-clean-local-inference",
      demoLiveOccurredAtIso(0),
      cleanQvacInferencePayload(),
      { artifact_id: artifactId, event_lineage_id: lineageId, event_version: 1, source_type_key: QVAC_INFERENCE_SOURCE },
    ),
    qvacLog,
  );
  const violation = await ingestQvac(
    db,
    eventBody(
      organizationId,
      environmentId,
      subjectId,
      "sb-qvac-sovereignty-violation",
      demoLiveOccurredAtIso(1),
      qvacSovereigntyViolationPayload(),
      { artifact_id: artifactId, event_lineage_id: lineageId, event_version: 2, source_type_key: QVAC_INFERENCE_SOURCE },
    ),
    qvacLog,
  );
  await labelQvacSovereigntyFailure(db, violation.event_id);
  const bundleLast = await ingestQvac(
    db,
    eventBody(
      organizationId,
      environmentId,
      subjectId,
      "sb-qvac-runtime-upgrade",
      demoLiveOccurredAtIso(2),
      qvacRuntimeUpgradePayload(2),
      { artifact_id: artifactId, event_lineage_id: lineageId, event_version: 3, source_type_key: QVAC_RUNTIME_UPGRADE_SOURCE },
    ),
    qvacLog,
  );
  return buildQvacBootstrap(environmentId, primaryProofIdFromProcess(bundleLast), {
    qvac_demo_action: "runtime_upgrade",
    qvac_scenario_label: qvacScenarioPresentationFields("runtime_upgrade").qvac_scenario_label,
  });
}

function qvacPayloadIsFailureBranch(payload: unknown): boolean {
  if (payload === null || typeof payload !== "object") return false;
  const p = payload as Record<string, unknown>;
  // Defense in depth: some internal/demo paths historically used "failure" while the UI wire action is "failure_proof".
  // Runtime Upgrade must never target sovereignty-violation lineages.
  if (p.qvac_demo_action === "failure_proof" || p.qvac_demo_action === "failure") return true;
  if (p.qvac_demo_scenario === "sovereignty_violation") return true;
  return false;
}

/** Latest event per lineage (max event_version). */
async function qvacTimelineHeadsByLineage(
  db: Db,
  params: { subjectId: string; organizationId: string; environmentId: string },
): Promise<
  Array<{
    eventLineageId: string;
    eventVersion: number;
    artifactId: string;
    occurredAt: Date;
    payload: unknown;
  }>
> {
  const rows = await db
    .select({
      eventLineageId: canonicalEvents.eventLineageId,
      eventVersion: canonicalEvents.eventVersion,
      artifactId: canonicalEvents.artifactId,
      occurredAt: canonicalEvents.occurredAt,
      payload: canonicalEvents.payload,
    })
    .from(canonicalEvents)
    .where(
      and(
        eq(canonicalEvents.subjectId, params.subjectId),
        eq(canonicalEvents.organizationId, params.organizationId),
        eq(canonicalEvents.environmentId, params.environmentId),
      ),
    );
  const best = new Map<
    string,
    { eventLineageId: string; eventVersion: number; artifactId: string; occurredAt: Date; payload: unknown }
  >();
  for (const r of rows) {
    const prev = best.get(r.eventLineageId);
    if (!prev || r.eventVersion > prev.eventVersion) {
      best.set(r.eventLineageId, {
        eventLineageId: r.eventLineageId,
        eventVersion: r.eventVersion,
        artifactId: r.artifactId,
        occurredAt: r.occurredAt,
        payload: r.payload,
      });
    }
  }
  return [...best.values()];
}

/**
 * Pick a lineage whose current tip is not a sovereignty failure so runtime upgrade appends clean/upgrade chains.
 * Most recent tip by occurredAt wins.
 */
async function findLatestQvacUpgradeableLineageTip(
  db: Db,
  params: { subjectId: string; organizationId: string; environmentId: string },
): Promise<{ eventLineageId: string; eventVersion: number; artifactId: string } | undefined> {
  const heads = await qvacTimelineHeadsByLineage(db, params);
  const upgradeable = heads.filter((h) => !qvacPayloadIsFailureBranch(h.payload));
  if (upgradeable.length === 0) return undefined;
  upgradeable.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
  const pick = upgradeable[0]!;
  return {
    eventLineageId: pick.eventLineageId,
    eventVersion: pick.eventVersion,
    artifactId: pick.artifactId,
  };
}

async function runQvacTargetedDemoAction(
  db: Db,
  organizationId: string,
  environmentId: string,
  demo_action: "clean_proof" | "failure" | "runtime_upgrade",
  qvacLog?: (msg: string) => void,
): Promise<SandboxBootstrapResult> {
  qvacLog?.("subject resolution start");
  let subjectId: string;
  try {
    subjectId = await seedQvacSandboxSubject(db, organizationId, environmentId);
  } catch (e) {
    throw new QvacResetError(
      "qvac_subject_resolution",
      e instanceof Error ? e.message : String(e),
      { cause: e },
    );
  }
  qvacLog?.("subject ok");

  if (demo_action === "runtime_upgrade") {
    let latestRow:
      | {
          eventLineageId: string;
          eventVersion: number;
          artifactId: string;
        }
      | undefined;

    latestRow = await findLatestQvacUpgradeableLineageTip(db, {
      subjectId,
      organizationId,
      environmentId,
    });

    if (!latestRow) {
      qvacLog?.("runtime_upgrade auto-seed: ingesting clean proof first (no upgradeable QVAC lineage)");
      const sequence = await nextTargetedDemoSequence(db, { organizationId, environmentId, subjectId });
      const lineageId = sandboxScopedUuid(environmentId, QVAC_SANDBOX_TEMPLATE, `qvac-lineage-${sequence}`);
      const artifactId = sandboxScopedUuid(environmentId, QVAC_SANDBOX_TEMPLATE, `qvac-artifact-${sequence}`);
      await ingestQvac(
        db,
        eventBody(
          organizationId,
          environmentId,
          subjectId,
          `sb-qvac-targeted-clean-${sequence}-prerun`,
          demoLiveOccurredAtIso(0),
          cleanQvacInferencePayload(),
          {
            artifact_id: artifactId,
            event_lineage_id: lineageId,
            event_version: 1,
            source_type_key: QVAC_INFERENCE_SOURCE,
          },
        ),
        qvacLog,
      );
      latestRow = {
        eventLineageId: lineageId,
        eventVersion: 1,
        artifactId,
      };
    }

    if (!latestRow) {
      throw new QvacResetError("qvac_payload_build", "runtime_upgrade could not resolve a canonical event after auto-seed.");
    }

    const upgraded = await ingestQvac(
      db,
      eventBody(
        organizationId,
        environmentId,
        subjectId,
        `sb-qvac-runtime-upgrade-${latestRow.eventVersion + 1}`,
        demoLiveOccurredAtIso(0),
        qvacRuntimeUpgradePayload(latestRow.eventVersion),
        {
          artifact_id: latestRow.artifactId,
          event_lineage_id: latestRow.eventLineageId,
          event_version: latestRow.eventVersion + 1,
          source_type_key: QVAC_RUNTIME_UPGRADE_SOURCE,
        },
      ),
      qvacLog,
    );
    const pres = qvacScenarioPresentationFields("runtime_upgrade");
    return buildQvacBootstrap(environmentId, primaryProofIdFromProcess(upgraded), {
      qvac_demo_action: pres.qvac_demo_action,
      qvac_scenario_label: pres.qvac_scenario_label,
    });
  }

  const sequence = await nextTargetedDemoSequence(db, { organizationId, environmentId, subjectId });
  const lineageId = sandboxScopedUuid(environmentId, QVAC_SANDBOX_TEMPLATE, `qvac-lineage-${sequence}`);
  const artifactId = sandboxScopedUuid(environmentId, QVAC_SANDBOX_TEMPLATE, `qvac-artifact-${sequence}`);

  if (demo_action === "clean_proof") {
    const clean = await ingestQvac(
      db,
      eventBody(
        organizationId,
        environmentId,
        subjectId,
        `sb-qvac-targeted-clean-${sequence}`,
        demoLiveOccurredAtIso(0),
        cleanQvacInferencePayload(),
        {
          artifact_id: artifactId,
          event_lineage_id: lineageId,
          event_version: 1,
          source_type_key: QVAC_INFERENCE_SOURCE,
        },
      ),
      qvacLog,
    );
    const pres = qvacScenarioPresentationFields("clean_proof");
    return buildQvacBootstrap(environmentId, primaryProofIdFromProcess(clean), {
      qvac_demo_action: pres.qvac_demo_action,
      qvac_scenario_label: pres.qvac_scenario_label,
    });
  }
  const violation = await ingestQvac(
    db,
    eventBody(
      organizationId,
      environmentId,
      subjectId,
      `sb-qvac-targeted-violation-${sequence}`,
      demoLiveOccurredAtIso(0),
      qvacSovereigntyViolationPayload(),
      {
        artifact_id: artifactId,
        event_lineage_id: lineageId,
        event_version: 1,
        source_type_key: QVAC_INFERENCE_SOURCE,
      },
    ),
    qvacLog,
  );
  await labelQvacSovereigntyFailure(db, violation.event_id);
  const presFail = qvacScenarioPresentationFields("failure_proof");
  return buildQvacBootstrap(environmentId, primaryProofIdFromProcess(violation), {
    qvac_demo_action: presFail.qvac_demo_action,
    qvac_scenario_label: presFail.qvac_scenario_label,
  });
}

async function seedDemoAllRailsSubject(
  db: Db,
  organizationId: string,
  environmentId: string,
  rail: RailType,
): Promise<void> {
  const subjectId = demoSandboxSubjectId(environmentId, rail);
  const existing = await db
    .select({ id: subjects.id })
    .from(subjects)
    .where(
      and(
        eq(subjects.id, subjectId),
        eq(subjects.organizationId, organizationId),
        eq(subjects.environmentId, environmentId),
      ),
    )
    .limit(1);
  if (existing.length === 0) {
    await createSubject(db, {
      organizationId,
      environmentId,
      railType: rail,
      subjectId,
    });
  }
  await applySandboxRailBaselineShapes(db, {
    organizationId,
    environmentId,
    subjectId,
    rail,
  });
}

async function runFullDemoAllRails(
  db: Db,
  organizationId: string,
  environmentId: string,
): Promise<SandboxBootstrapResult> {
  for (const rail of DEMO_SUBJECT_RAIL_ORDER) {
    await seedDemoAllRailsSubject(db, organizationId, environmentId, rail);
  }
  return buildDemoAllRailsBootstrap(environmentId);
}

async function runTargetedDemoAction(
  db: Db,
  organizationId: string,
  environmentId: string,
  rail: RailType,
  demo_action: DemoSandboxAction,
): Promise<SandboxBootstrapResult> {
  const subjectId = demoSandboxSubjectId(environmentId, rail);
  await applySandboxRailBaselineShapes(db, {
    organizationId,
    environmentId,
    subjectId,
    rail,
  });

  const sequence = await nextTargetedDemoSequence(db, { organizationId, environmentId, subjectId });
  const lineageId = sandboxScopedUuid(environmentId, DEMO_TEMPLATE, `lineage-${rail}-${demo_action}-${sequence}`);

  switch (demo_action) {
    case "clean_proof":
      await ingest(
        db,
        eventBody(
          organizationId,
          environmentId,
          subjectId,
          `sb-${DEMO_TEMPLATE}-${rail}-replay-clean-${sequence}`,
          demoLiveOccurredAtIso(),
          cleanPayloadForRail(rail),
          { event_lineage_id: lineageId, event_version: 1 },
        ),
      );
      break;
    case "failure":
      await ingest(
        db,
        eventBody(
          organizationId,
          environmentId,
          subjectId,
          `sb-${DEMO_TEMPLATE}-${rail}-fail-${sequence}`,
          demoLiveOccurredAtIso(),
          demoFailurePayloadForRail(rail),
          { event_lineage_id: lineageId, event_version: 1 },
        ),
      );
      break;
    case "version_update":
      await ingest(
        db,
        eventBody(
          organizationId,
          environmentId,
          subjectId,
          `sb-${DEMO_TEMPLATE}-${rail}-v1-${sequence}`,
          demoLiveOccurredAtIso(0),
          cleanPayloadForRail(rail),
          { event_lineage_id: lineageId, event_version: 1 },
        ),
      );
      await ingest(
        db,
        eventBody(
          organizationId,
          environmentId,
          subjectId,
          `sb-${DEMO_TEMPLATE}-${rail}-v2-${sequence}`,
          demoLiveOccurredAtIso(1),
          demoVersionBumpSecondPayloadForRail(rail),
          { event_lineage_id: lineageId, event_version: 2 },
        ),
      );
      break;
    default:
      throw new Error(`unknown demo_action`);
  }

  return buildDemoAllRailsBootstrap(environmentId);
}

export type RunSandboxScenarioParams = {
  organizationId: string;
  environmentId: string;
  template: SandboxScenarioTemplate;
  /** Appends one rail scenario (`demo_all_rails` only). */
  targeted?: { rail: RailType; demo_action: DemoSandboxAction };
  /** Single QVAC ingest step (`qvac_sandbox_demo` only; does not run the 3-scenario bundle). */
  qvac_demo_action?: "clean_proof" | "failure" | "runtime_upgrade";
  /** Structured `[QVAC-RESET]` pipeline logs (QVAC template only; forwarded from HTTP layer). */
  qvac_reset_log?: (msg: string) => void;
};

/**
 * Creates normal subjects + real POST /events-equivalent ingest via `processEvent`.
 * IDs are deterministic per (environmentId, template, role) for stable replay.
 */
export async function runSandboxScenario(
  db: Db,
  params: RunSandboxScenarioParams,
): Promise<SandboxBootstrapResult> {
  const { organizationId, environmentId, template } = params;

  if (params.qvac_demo_action) {
    if (template !== QVAC_SANDBOX_TEMPLATE) {
      throw new Error("qvac_demo_action requires qvac_sandbox_demo template");
    }
    return runQvacTargetedDemoAction(
      db,
      organizationId,
      environmentId,
      params.qvac_demo_action,
      params.qvac_reset_log,
    );
  }

  if (params.targeted) {
    if (template !== DEMO_TEMPLATE) {
      throw new Error("targeted sandbox replay requires demo_all_rails template");
    }
    return runTargetedDemoAction(db, organizationId, environmentId, params.targeted.rail, params.targeted.demo_action);
  }

  const sid = (part: string) => sandboxScopedUuid(environmentId, template, part);

  switch (template) {
    case QVAC_SANDBOX_TEMPLATE:
      return runQvacSandboxDemo(db, organizationId, environmentId, params.qvac_reset_log);

    case "demo_all_rails":
      return runFullDemoAllRails(db, organizationId, environmentId);

    case "clean_first_proof": {
      const subjectId = sid("subject-a");
      await createSubject(db, {
        organizationId,
        environmentId,
        railType: "system",
        subjectId,
      });
      await ingest(
        db,
        eventBody(organizationId, environmentId, subjectId, `sb-${template}-t1`, demoLiveOccurredAtIso(), cleanSystemControlPayload()),
      );
      return { template, primary_subject_id: subjectId, subject_ids: [subjectId] };
    }

    case "mixed_pass_fail": {
      const goodId = sid("subject-good");
      const badId = sid("subject-bad");
      await createSubject(db, { organizationId, environmentId, railType: "system", subjectId: goodId });
      await createSubject(db, { organizationId, environmentId, railType: "system", subjectId: badId });
      await ingest(
        db,
        eventBody(organizationId, environmentId, goodId, `sb-${template}-ok`, demoLiveOccurredAtIso(0), cleanSystemControlPayload()),
      );
      await ingest(
        db,
        eventBody(
          organizationId,
          environmentId,
          badId,
          `sb-${template}-bad`,
          demoLiveOccurredAtIso(1),
          cleanSystemControlPayload({
            policy: { tags: ["blocked"], version: "v1" },
          }),
        ),
      );
      return { template, primary_subject_id: goodId, subject_ids: [goodId, badId] };
    }

    case "baseline_gap": {
      const subjectId = sid("subject-a");
      await createSubject(db, { organizationId, environmentId, railType: "system", subjectId });
      await db
        .delete(baselines)
        .where(and(eq(baselines.subjectId, subjectId), eq(baselines.angle, "policy_integrity")));
      await ingest(
        db,
        eventBody(organizationId, environmentId, subjectId, `sb-${template}-t1`, demoLiveOccurredAtIso(), cleanSystemControlPayload()),
      );
      return { template, primary_subject_id: subjectId, subject_ids: [subjectId] };
    }

    case "identity_mismatch": {
      const subjectId = sid("subject-a");
      await createSubject(db, { organizationId, environmentId, railType: "system", subjectId });
      await ingest(
        db,
        eventBody(
          organizationId,
          environmentId,
          subjectId,
          `sb-${template}-t1`,
          demoLiveOccurredAtIso(),
          cleanSystemControlPayload({
            identity_access: {
              actor_id: "actor-demo-001",
              role: "clinical_integrator",
              principal_id: "actor-demo-001",
              granted_scopes: ["read:proofs"],
              scopes: ["read:proofs"],
              tenant_id: "tenant_wrong",
              access_log_present: true,
              token_valid: true,
              token_expired: false,
            },
          }),
        ),
      );
      return { template, primary_subject_id: subjectId, subject_ids: [subjectId] };
    }

    case "policy_violation": {
      const subjectId = sid("subject-a");
      await createSubject(db, { organizationId, environmentId, railType: "system", subjectId });
      await ingest(
        db,
        eventBody(
          organizationId,
          environmentId,
          subjectId,
          `sb-${template}-t1`,
          demoLiveOccurredAtIso(),
          cleanSystemControlPayload({ policy: { tags: ["export_denied"], version: "v1" } }),
        ),
      );
      return { template, primary_subject_id: subjectId, subject_ids: [subjectId] };
    }

    case "lineage_version_bump": {
      const subjectId = sid("subject-a");
      const lineageId = sid("lineage-root");
      await createSubject(db, { organizationId, environmentId, railType: "system", subjectId });
      await ingest(
        db,
        eventBody(
          organizationId,
          environmentId,
          subjectId,
          `sb-${template}-v1`,
          demoLiveOccurredAtIso(0),
          cleanSystemControlPayload({ workflow: { stage: "commit" } }),
          { event_lineage_id: lineageId, event_version: 1 },
        ),
      );
      await ingest(
        db,
        eventBody(
          organizationId,
          environmentId,
          subjectId,
          `sb-${template}-v2`,
          demoLiveOccurredAtIso(1),
          cleanSystemControlPayload({ workflow: { stage: "verify" } }),
          { event_lineage_id: lineageId, event_version: 2 },
        ),
      );
      return { template, primary_subject_id: subjectId, subject_ids: [subjectId] };
    }

    case "governed_model_response": {
      const subjectId = sid("subject-model");
      await createSubject(db, { organizationId, environmentId, railType: "model", subjectId });
      await ingest(
        db,
        eventBody(
          organizationId,
          environmentId,
          subjectId,
          `sb-${template}-t1`,
          demoLiveOccurredAtIso(),
          cleanModelPolicyCheckedPayload(),
        ),
      );
      return { template, primary_subject_id: subjectId, subject_ids: [subjectId] };
    }
  }
}

export function isDemoSandboxAction(v: string): v is DemoSandboxAction {
  return v === "clean_proof" || v === "failure" || v === "version_update";
}
