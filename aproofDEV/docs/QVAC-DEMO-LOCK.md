# QVAC Demo Lock

This document freezes the finalized AProof x QVAC demo behavior for recording and submission.

## Final Demo Flow

The demo is the QVAC Local AI Runtime workspace using the `qvac_sandbox_demo` template.

1. Start the stack and open `http://127.0.0.1:5173/app/proofs`.
2. Use **Run Clean Proof** to generate the clean local-first runtime proof.
3. Use **Run Failure Proof** to generate the intentional sovereignty violation proof.
4. Use **Runtime Upgrade** to advance the runtime lineage while preserving artifact and lineage continuity.
5. Use **Reset Demo** to clear demo event/proof/failure state for replay.
6. Use **Sign out** when ending the session; this exits the workspace without changing proof semantics.

## Expected Clean Proof Behavior

- Seven-angle proof generation completes through the normal AProof pipeline.
- The proof is deterministic and conformant.
- Proof summary matches the QVAC local-first baseline expectations.
- Proofs tab shows the generated proof row.
- Events accumulate until **Reset Demo** or **Sign out**.
- Anchor metadata reflects the active anchor mode:
  - sandbox/local when sandbox mode is active;
  - Solana Devnet tx metadata when `ANCHOR_MODE=solana-devnet` is configured and devnet succeeds;
  - honest Solana Devnet failure metadata when devnet RPC/wallet/confirmation fails.

## Expected Failure Proof Behavior

- The intended QVAC sovereignty violation is detected.
- Failure Locator remains available and points to the violation.
- Deterministic proof construction still succeeds.
- Proof validity and anchor validity remain separate.
- The proof remains visible in the Proofs and Failures flows.
- Anchor behavior follows the active anchor mode without silent fallback.

## Expected Runtime Upgrade Behavior

- Runtime upgrade preserves the same `artifact_id`.
- Runtime upgrade preserves the same `event_lineage_id`.
- Runtime upgrade increments the event version.
- Traceability progresses along the active QVAC runtime lineage.
- A new proof is generated for the upgraded version.
- In devnet mode, the upgraded proof gets a separate anchor attempt/batch from the clean proof.

## Expected Traceability Behavior

- Traceability shows the progressed lineage only.
- Version rows use the same proof envelope source as Proof detail.
- For the same `proof_id`, Proof detail and Traceability anchor metadata match:
  - `tx_signature`
  - `explorer_url`
  - `root_hash`
  - `anchor_batch_id`
  - `proof_digest`
  - `anchor_status`
- No stale or unrelated lineage should be shown after Reset Demo.

## Expected Sandbox Anchor Behavior

- Sandbox mode remains available when `ANCHOR_MODE` is unset, `mock`, or `sandbox`.
- Sandbox anchoring uses deterministic local simulated attestation.
- Sandbox UI copy remains sandbox-specific.
- No Solana transaction is claimed in sandbox mode.
- Reset Demo clears sandbox demo state for replay.

## Expected Devnet Anchor Behavior

- `ANCHOR_MODE=solana-devnet` dominates, including when `APROOF_QVAC_DEMO_MODE=local`.
- Devnet anchoring uses real Solana Devnet memo transactions.
- Devnet success shows:
  - `anchor_mode=solana_devnet`
  - `network=solana-devnet`
  - `tx_signature`
  - `explorer_url`
  - `wallet_public_key`
  - confirmation status
  - on-chain slot when available
- Devnet failure shows:
  - `anchor_status=anchor_failed`
  - Solana Devnet attempt labeling
  - failure step
  - failure reason
- Devnet mode never silently falls back to sandbox and never inserts a simulated success state.

## Reset And Signout Behavior

- **Reset Demo** clears QVAC demo event/proof/failure state and returns the workspace to a replay-ready state.
- **Sign out** ends the current session.
- Events stack during a session until Reset Demo or Sign out.
- Proof rows should not collapse or disappear during normal Clean Proof, Failure Proof, or Runtime Upgrade flows.

## Final Command Checklist

Run before recording/submission:

```bash
npm run integrity
npm run qvac:harness:verify
npm run harness:repo
```

If a long harness stalls in the local environment, run focused equivalents and record the result in `LOGS.local.md` (gitignored) or your own notes:

```bash
npm run typecheck --prefix APROOF
npm run typecheck --prefix frontend
npm run test:qvac:harness --prefix frontend
npm run test:qvac:harness --prefix APROOF
npm run qvac:devnet:ready
```

This is the locked demo state. Do not change proof logic, canonicalization, lineage semantics, QVAC baselines, anchoring mode resolution, or frontend UX unless a real regression is found.
