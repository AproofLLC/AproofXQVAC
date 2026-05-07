/**
 * Public entry surface for Solana devnet anchoring (QVAC / API consumers).
 * Implementation lives in `src/anchor/solana-devnet-anchor.ts`.
 */
export {
  anchorProofBatchToSolanaDevnet,
  buildSolanaExplorerUrl,
  ensureDevnetBalance,
  ensureDevnetWallet,
  resolveSolanaDevnetConfig,
  submitSolanaDevnetMemo,
} from "../anchor/solana-devnet-anchor.js";
