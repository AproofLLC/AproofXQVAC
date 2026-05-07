import { describe, expect, it } from "vitest";
import { isSolanaRpcRateLimited, mapSolanaRpcCallerError } from "./solana-rpc-errors.js";

describe("solana-rpc-errors", () => {
  it("detects 429 in message", () => {
    expect(isSolanaRpcRateLimited(new Error("Request failed 429 Too Many Requests"))).toBe(true);
  });

  it("maps rate limit to FAILED_STEP rpc and standard message", () => {
    const m = mapSolanaRpcCallerError(new Error("server response 429 error"), "LATEST_BLOCKHASH");
    expect(m.step).toBe("rpc");
    expect(m.error).toBe("RPC rate limited / 429");
  });

  it("preserves non-rate-limit fallback step", () => {
    const m = mapSolanaRpcCallerError(new Error("boom"), "LATEST_BLOCKHASH");
    expect(m.step).toBe("LATEST_BLOCKHASH");
    expect(m.error).toBe("boom");
  });
});
