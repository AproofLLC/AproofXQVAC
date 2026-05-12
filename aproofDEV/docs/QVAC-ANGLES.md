# QVAC demo — seven angles (public harness)

This document describes the **seven deterministic integrity angles** surfaced in the **AProof × QVAC Demo Harness**. It explains **public governance semantics** only — not proprietary production policy engines or internal automation.

## Angle names (canonical)

These IDs match `product_proof.angles[].angle` in the API and `CANONICAL_ANGLE_KEYS` in the frontend:

1. `policy_integrity`  
2. `identity_access_integrity`  
3. `operational_integrity`  
4. `model_identity_integrity`  
5. `retrieval_integrity`  
6. `deterministic_integrity`  
7. `cross_system_integrity`  

## What each angle is checking (demo-level)

| Angle | Governance intent (demo) |
|-------|---------------------------|
| **Policy** | Required tags, rails, and contract rules — for QVAC this includes **local-first** / **sovereignty** expectations in the sandbox baseline. |
| **Identity & access** | Who invoked the runtime and under which organizational / environment scope. |
| **Operational** | Whether the run completed coherently (errors, ordering, operational flags). |
| **Model identity** | Declared model / engine identity vs the baseline fingerprint the subject expects. |
| **Retrieval** | When retrieval/tools apply: locality and trace constraints vs remote dependencies. |
| **Deterministic** | Canonical fields and inputs adequate for stable digests / replay comparisons. |
| **Cross-system** | External touchpoints (egress, integration references) vs baseline posture. |

## Compared fields and evidence

Each angle row may include:

- **`reason_code`** — stable machine-readable outcome (see UI “explain” copy).  
- **`evidence_refs`**, **`compared_fields`**, **`changed_fields`** — structured deltas the engine recorded.  
- **Baseline vs actual** summaries where the template populates them.

Exact field presence depends on the event payload and baseline; the UI **Truth** sections show the raw JSON for judges.

## Pass / fail semantics (UI)

- **Conformant-looking statuses** include values such as **`conformant`**, **`verified`**, **`pass`** (normalization may vary slightly by rail — treat the badge text as source of truth for the snapshot).  
- **Non-conformant** rows drive remediation copy and tie into **failure localization** (failure locator / failures API).

**Sandbox vs production:** this repo documents **harness** semantics. It does **not** claim third-party certification.

## Failure localization

When a scenario fails:

1. Identify the **first non-conformant angle** in the seven-angle table.  
2. Read **`reason_code`** and engine explanation strings in the UI.  
3. Open **Failures** / failure intelligence panels if the scenario routed there.

For anchoring failures separate from proof validity, see **`QVAC-ANCHORING.md`**.
