/**
 * QVAC / proofs Summary tab — which verification headline rows to show.
 * Keep logic centralized for regression tests (Solana devnet vs local-only vs sandbox).
 */
export type ProofSummaryVerificationStatus =
  | "loading"
  | "valid"
  | "invalid"
  | "not_anchored"
  | "local_valid"
  | "error";

export type ProofSummaryAnchorFields = {
  anchor_mode?: string | null;
  anchor_status?: string | null;
  anchor_tx_hash?: string | null;
  anchor_explorer_url?: string | null;
  anchor_chain?: string | null;
};

export function computeProofSummaryVerificationCopy(
  pp: ProofSummaryAnchorFields,
  verificationStatus: ProofSummaryVerificationStatus | (string & {}),
  opts?: { qvacSandboxPresentation?: boolean },
): {
  solanaDevnetChainReady: boolean;
  showVerifiedAgainstSolanaDevnetAnchor: boolean;
  showProofVerifiedLocally: boolean;
  showSandboxProofBatchGenerated: boolean;
  showSandboxAnchorStored: boolean;
  showVerifiedAgainstAnchoredRoot: boolean;
} {
  /** QVAC demo UI or canonical sandbox route — not legacy `anchor_chain: "sandbox"` alone. */
  const treatAsQvacSandboxSummary =
    Boolean(opts?.qvacSandboxPresentation) || pp.anchor_chain?.trim() === "solana-sandbox";

  const solanaDevnetChainReady =
    !treatAsQvacSandboxSummary &&
    pp.anchor_mode === "solana-devnet" &&
    pp.anchor_status === "anchored" &&
    Boolean(pp.anchor_tx_hash?.trim()) &&
    Boolean(pp.anchor_explorer_url?.trim()) &&
    pp.anchor_chain?.trim() === "solana-devnet";

  const showVerifiedAgainstSolanaDevnetAnchor =
    !treatAsQvacSandboxSummary && verificationStatus === "valid" && solanaDevnetChainReady;

  const sandboxAnchorComplete =
    treatAsQvacSandboxSummary && verificationStatus === "valid" && pp.anchor_status === "anchored";

  const showProofVerifiedLocally = treatAsQvacSandboxSummary
    ? sandboxAnchorComplete
    : verificationStatus !== "loading" &&
      (verificationStatus === "local_valid" ||
        pp.anchor_status === "anchor_failed" ||
        (pp.anchor_mode === "solana-devnet" &&
          !solanaDevnetChainReady &&
          (verificationStatus === "valid" || verificationStatus === "local_valid"))) &&
      verificationStatus !== "invalid" &&
      verificationStatus !== "error";

  const showSandboxProofBatchGenerated = sandboxAnchorComplete;
  const showSandboxAnchorStored = sandboxAnchorComplete;

  /** Never claim “anchored root” without a real devnet transaction + explorer attestation. */
  const showVerifiedAgainstAnchoredRoot = false;

  return {
    solanaDevnetChainReady,
    showVerifiedAgainstSolanaDevnetAnchor,
    showProofVerifiedLocally,
    showSandboxProofBatchGenerated,
    showSandboxAnchorStored,
    showVerifiedAgainstAnchoredRoot,
  };
}
