/**
 * Classify dedicated Solana RPC providers from URL host (diagnostics only; never selects RPC).
 */
export type SolanaRpcProviderLabel =
  | "helius"
  | "quicknode"
  | "alchemy"
  | "chainstack"
  | "triton"
  | "solana_public"
  | "custom";

export function detectSolanaRpcProvider(rpcUrl: string): {
  id: SolanaRpcProviderLabel;
  /** Human label for logs and GET /qvac/anchor/diagnostics */
  label: string;
} {
  let host = "";
  try {
    host = new URL(rpcUrl).hostname.toLowerCase();
  } catch {
    return { id: "custom", label: "custom" };
  }

  if (host.includes("helius-rpc.com") || host.includes("helius.xyz")) {
    return { id: "helius", label: "Helius" };
  }
  if (host.includes("quiknode.pro") || host.includes("quicknode.com")) {
    return { id: "quicknode", label: "QuickNode" };
  }
  if (host.includes("alchemy.com") || host.includes("alchemyapi.io") || host.includes("g.alchemy.com")) {
    return { id: "alchemy", label: "Alchemy" };
  }
  if (host.includes("chainstack.com")) {
    return { id: "chainstack", label: "Chainstack" };
  }
  if (host.includes("triton.one") || host.includes("rpcpool.com") || host.includes("jupiter")) {
    return { id: "triton", label: "Triton / RPC pool" };
  }
  if (host === "api.devnet.solana.com" || host === "api.mainnet-beta.solana.com" || host.endsWith(".solana.com")) {
    return { id: "solana_public", label: "Solana public RPC" };
  }
  return { id: "custom", label: "custom" };
}
