export type CanonicalAnchorMetadata = {
  anchor_id: string | null;
  batch_id: string | null;
  root_hash: string | null;
  proof_count: number | null;
  proof_ids: string[];
  network: string | null;
  cluster: string | null;
  anchor_mode: string | null;
  tx_signature: string | null;
  explorer_url: string | null;
  wallet_public_key: string | null;
  status: "pending" | "confirmed" | "failed" | "mocked" | "disabled" | "confirmation_pending";
  confirmation_status: string | null;
  anchored_at: string | null;
  created_at: string | null;
  error_message: string | null;
};

function asString(v: unknown): string | null {
  return typeof v === "string" && v.trim().length > 0 ? v : null;
}

export function normalizeAnchorMetadataFromApi(
  input: unknown,
  opts?: { forceLocalSandbox?: boolean },
): CanonicalAnchorMetadata {
  const i = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const tx = asString(i.tx_signature) ?? asString(i.anchor_tx_hash);
  /** Prefer proof-record `anchor_batch_id` over normalized `batch_id` so UI matches `product_proof` (Summary). */
  const batch = asString(i.anchor_batch_id) ?? asString(i.batch_id) ?? asString(i.anchor_id);
  const rawNetwork = asString(i.network) ?? asString(i.anchor_chain);
  const rawMode = asString(i.anchor_mode);
  const mode =
    rawMode === "solana-devnet" || rawMode === "sandbox" || rawMode === "mock" || rawMode === "disabled"
      ? rawMode
      : rawNetwork === "solana-devnet"
        ? "solana-devnet"
        : rawNetwork === "solana-sandbox"
          ? "sandbox"
          : "mock";
  const realDevnet = mode === "solana-devnet" && Boolean(tx);
  const network = realDevnet
    ? "solana-devnet"
    : mode === "solana-devnet"
      ? "solana-devnet"
      : mode === "sandbox"
        ? "solana-sandbox"
        : mode === "disabled"
          ? "solana-sandbox"
          : "mock";
  const anchorStatusApi = asString(i.anchor_status);
  const explicitStatus = asString(i.status);
  const proofCountRaw = i.proof_count ?? i.anchor_proof_count;
  const proofCountVal = typeof proofCountRaw === "number" && Number.isFinite(proofCountRaw) ? proofCountRaw : null;
  const proofIdsRaw = Array.isArray(i.proof_ids)
    ? i.proof_ids
    : Array.isArray(i.anchor_proof_ids)
      ? i.anchor_proof_ids
      : [];
  const proofIds = proofIdsRaw.filter((x): x is string => typeof x === "string");
  /** When `proof_ids` is present, count must match list length (batch metadata must not under-report). */
  const proofCountSynced =
    proofIds.length > 0 ? proofIds.length : proofCountVal !== null ? proofCountVal : null;
  const status: "pending" | "confirmed" | "failed" | "mocked" | "disabled" | "confirmation_pending" =
    explicitStatus === "pending" ||
    explicitStatus === "confirmed" ||
    explicitStatus === "failed" ||
    explicitStatus === "mocked" ||
    explicitStatus === "disabled" ||
    explicitStatus === "confirmation_pending"
      ? explicitStatus
      : anchorStatusApi === "anchor_failed"
        ? "failed"
      : anchorStatusApi === "confirmation_pending" && tx && realDevnet
        ? "confirmation_pending"
      : anchorStatusApi === "pending" || anchorStatusApi === "anchor_pending" || anchorStatusApi === "batched"
        ? "pending"
      : asString(i.error_message)
        ? "failed"
        : mode === "disabled"
          ? "disabled"
          : tx && realDevnet && anchorStatusApi === "anchored"
            ? "confirmed"
          : tx && realDevnet
            ? "confirmed"
          : batch && realDevnet
              ? "pending"
          : batch
            ? "mocked"
            : mode === "solana-devnet"
              ? "pending"
              : "mocked";
  const anchoredAt = asString(i.anchored_at) ?? asString(i.anchor_timestamp);
  const explorer =
    mode === "solana-devnet" && tx
      ? asString(i.explorer_url) ?? asString(i.anchor_explorer_url)
      : null;
  const wallet = mode === "solana-devnet" && tx ? asString(i.wallet_public_key) : null;
  const out: CanonicalAnchorMetadata = {
    anchor_id: asString(i.anchor_id) ?? batch,
    batch_id: batch,
    root_hash: asString(i.root_hash) ?? asString(i.anchor_root_hash),
    proof_count: proofCountSynced,
    proof_ids: proofIds,
    network,
    cluster: mode === "solana-devnet" ? (asString(i.cluster) ?? "devnet") : null,
    anchor_mode: mode,
    tx_signature: tx,
    explorer_url: explorer,
    wallet_public_key: wallet,
    status,
    confirmation_status: asString(i.confirmation_status),
    anchored_at: anchoredAt,
    created_at: asString(i.created_at),
    error_message: asString(i.error_message),
  };
  if (opts?.forceLocalSandbox) {
    return {
      ...out,
      network: "solana-sandbox",
      anchor_mode: "sandbox",
      cluster: null,
      tx_signature: null,
      explorer_url: null,
      wallet_public_key: null,
    };
  }
  return out;
}

export function shortHash(value: string | null, prefix = 8, suffix = 8): string {
  if (!value) return "—";
  if (value.length <= prefix + suffix + 1) return value;
  return `${value.slice(0, prefix)}…${value.slice(-suffix)}`;
}
