import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertWalletCliClusterIsDevnet,
  DEFAULT_ENSURE_TARGET_SOL,
  keypairFromSecretKeyJson,
  parseWalletEnsureTargetLamports,
  resolveWalletCliRpcUrl,
  resolveWalletKeypairAbsolute,
  WALLET_CLI_DEVNET_RPC_DEFAULT,
} from "./solana-devnet-wallet-lib.js";

describe("solana-devnet-wallet-lib", () => {
  it("resolves default keypair path under cwd", () => {
    const cwd = path.join(os.tmpdir(), `aproof-wallet-lib-${Date.now()}`);
    const p = resolveWalletKeypairAbsolute(cwd, {});
    expect(p).toBe(path.resolve(cwd, ".local", "solana", "anchor-devnet.json"));
  });

  it("respects SOLANA_KEYPAIR_PATH relative to cwd", () => {
    const cwd = path.join(os.tmpdir(), `aproof-wallet-lib-custom-${Date.now()}`);
    const p = resolveWalletKeypairAbsolute(cwd, { SOLANA_KEYPAIR_PATH: "custom/k.json" });
    expect(p).toBe(path.resolve(cwd, "custom", "k.json"));
  });

  it("rejects non-devnet clusters", () => {
    expect(() => assertWalletCliClusterIsDevnet("mainnet-beta")).toThrow(/devnet-only/);
    expect(() => assertWalletCliClusterIsDevnet("testnet")).toThrow(/devnet-only/);
    expect(() => assertWalletCliClusterIsDevnet("localnet")).toThrow(/devnet-only/);
    expect(() => assertWalletCliClusterIsDevnet("staging")).toThrow(/expected devnet/);
  });

  it("accepts devnet and empty cluster", () => {
    expect(() => assertWalletCliClusterIsDevnet(undefined)).not.toThrow();
    expect(() => assertWalletCliClusterIsDevnet("devnet")).not.toThrow();
    expect(() => assertWalletCliClusterIsDevnet("  DEVNET  ")).not.toThrow();
  });

  it("parses target lamports: MIN wins, then SOL, then default 0.05 SOL", () => {
    expect(
      parseWalletEnsureTargetLamports({
        SOLANA_MIN_BALANCE_LAMPORTS: "5",
        SOLANA_TARGET_BALANCE_SOL: "99",
      } as NodeJS.ProcessEnv),
    ).toBe(5);
    expect(
      parseWalletEnsureTargetLamports({
        SOLANA_TARGET_BALANCE_SOL: "0.1",
      } as NodeJS.ProcessEnv),
    ).toBe(100_000_000);
    expect(parseWalletEnsureTargetLamports({} as NodeJS.ProcessEnv)).toBe(
      Math.floor(DEFAULT_ENSURE_TARGET_SOL * 1_000_000_000),
    );
  });

  it("defaults RPC when unset", () => {
    expect(resolveWalletCliRpcUrl({} as NodeJS.ProcessEnv)).toBe(WALLET_CLI_DEVNET_RPC_DEFAULT);
    expect(resolveWalletCliRpcUrl({ SOLANA_RPC_URL: " https://x.example/rpc " } as NodeJS.ProcessEnv)).toBe(
      "https://x.example/rpc",
    );
  });

  it("rejects invalid keypair JSON", () => {
    expect(() => keypairFromSecretKeyJson("not json")).toThrow(/not valid JSON/);
    expect(() => keypairFromSecretKeyJson(JSON.stringify([1, 2]))).toThrow(/64-byte/);
  });
});
