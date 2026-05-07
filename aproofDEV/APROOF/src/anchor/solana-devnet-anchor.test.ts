import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { Keypair } from "@solana/web3.js";
import { describe, expect, it, vi } from "vitest";
import {
  buildCanonicalMemoPayload,
  buildSolanaExplorerUrl,
  ensureDevnetBalanceLamports,
  loadOrCreateAnchorKeypair,
  resolveAnchorMode,
  resolveSolanaDevnetConfig,
  SolanaAnchorRpcError,
} from "./solana-devnet-anchor.js";

describe("solana devnet anchor config", () => {
  it("defaults to mock when ANCHOR_MODE missing", () => {
    expect(resolveAnchorMode({} as NodeJS.ProcessEnv)).toBe("mock");
  });

  it("resolves sandbox/mode variants without claiming devnet", () => {
    expect(resolveAnchorMode({ ANCHOR_MODE: "sandbox" })).toBe("sandbox");
    expect(resolveAnchorMode({ ANCHOR_MODE: "mock" })).toBe("mock");
    expect(resolveAnchorMode({ ANCHOR_MODE: "disabled" })).toBe("disabled");
  });

  it("requires an existing keypair file when SOLANA_AUTOCREATE_DEVNET_WALLET is false", () => {
    const missing = path.join(os.tmpdir(), `aproof-missing-kp-${randomUUID()}.json`);
    expect(() =>
      resolveSolanaDevnetConfig({
        ANCHOR_MODE: "solana-devnet",
        SOLANA_RPC_URL: "https://api.devnet.solana.com",
        SOLANA_CLUSTER: "devnet",
        SOLANA_KEYPAIR_PATH: missing,
      }),
    ).toThrow(/file does not exist/);
  });

  it("requires explicit SOLANA_CLUSTER=devnet", () => {
    expect(() =>
      resolveSolanaDevnetConfig({
        ANCHOR_MODE: "solana-devnet",
        SOLANA_RPC_URL: "https://api.devnet.solana.com",
        SOLANA_KEYPAIR_PATH: "x",
      } as NodeJS.ProcessEnv),
    ).toThrow(/SOLANA_CLUSTER must be explicitly set/);
  });

  it("autocreate false + missing keypair fails clearly", () => {
    expect(() =>
      resolveSolanaDevnetConfig({
        ANCHOR_MODE: "solana-devnet",
        SOLANA_RPC_URL: "https://api.devnet.solana.com",
        SOLANA_CLUSTER: "devnet",
        SOLANA_KEYPAIR_PATH: "Z:/missing/anchor-devnet.json",
      }),
    ).toThrow(/file does not exist/);
  });

  it("autocreate true + missing keypair creates local keypair", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aproof-solana-"));
    try {
      const cfg = resolveSolanaDevnetConfig({
        ANCHOR_MODE: "solana-devnet",
        SOLANA_RPC_URL: "https://api.devnet.solana.com",
        SOLANA_CLUSTER: "devnet",
        SOLANA_AUTOCREATE_DEVNET_WALLET: "true",
        SOLANA_KEYPAIR_PATH: path.join(dir, "anchor-devnet.json"),
      });
      const kp = await loadOrCreateAnchorKeypair(cfg);
      expect(kp.publicKey.toBase58().length).toBeGreaterThan(20);
      const kp2 = await loadOrCreateAnchorKeypair(cfg);
      expect(kp2.publicKey.toBase58()).toBe(kp.publicKey.toBase58());
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("auto-airdrop false does not request airdrop", async () => {
    const kp = Keypair.generate();
    const getBalance = vi.fn().mockResolvedValue(1000);
    const requestAirdrop = vi.fn();
    const confirmTransaction = vi.fn();
    const config = {
      rpcUrl: "https://api.devnet.solana.com",
      cluster: "devnet",
      keypairPath: "x",
      keypairPathAbsolute: "x",
      explorerBaseUrl: "https://explorer.solana.com",
      autoCreateDevnetWallet: false,
      autoAirdropDevnet: false,
      minBalanceLamports: 10000000,
      operationalTargetLamports: 10000000,
      airdropMaxRounds: 3,
    };
    await expect(
      ensureDevnetBalanceLamports(
        { getBalance, requestAirdrop, confirmTransaction } as any,
        kp,
        config,
      ),
    ).rejects.toBeInstanceOf(SolanaAnchorRpcError);
    expect(requestAirdrop).not.toHaveBeenCalled();
  });

  it("auto-airdrop true requests airdrop when low", async () => {
    const kp = Keypair.generate();
    const getBalance = vi.fn().mockResolvedValueOnce(1000).mockResolvedValueOnce(2000000000);
    const requestAirdrop = vi.fn().mockResolvedValue("sig");
    const confirmTransaction = vi.fn().mockResolvedValue(undefined);
    const config = {
      rpcUrl: "https://api.devnet.solana.com",
      cluster: "devnet",
      keypairPath: "x",
      keypairPathAbsolute: "x",
      explorerBaseUrl: "https://explorer.solana.com",
      autoCreateDevnetWallet: false,
      autoAirdropDevnet: true,
      minBalanceLamports: 10000000,
      operationalTargetLamports: 10000000,
      airdropMaxRounds: 3,
    };
    await ensureDevnetBalanceLamports(
      { getBalance, requestAirdrop, confirmTransaction } as any,
      kp,
      config,
    );
    expect(requestAirdrop).toHaveBeenCalledOnce();
    expect(confirmTransaction).toHaveBeenCalledWith("sig", "confirmed");
  });

  it("autocreate true + missing keypair defaults to local devnet wallet path", () => {
    const cfg = resolveSolanaDevnetConfig({
      ANCHOR_MODE: "solana-devnet",
      SOLANA_RPC_URL: "https://api.devnet.solana.com",
      SOLANA_CLUSTER: "devnet",
      SOLANA_AUTOCREATE_DEVNET_WALLET: "true",
    });
    expect(cfg.keypairPath.replace(/\\/g, "/")).toBe(".local/solana/anchor-devnet.json");
  });

  it("auto-airdrop true fails clearly when airdrop cannot be confirmed", async () => {
    const prevDemo = process.env.APROOF_QVAC_DEMO_MODE;
    const prevFast = process.env.APROOF_SOLANA_DEMO_FAST_RETRY;
    delete process.env.APROOF_QVAC_DEMO_MODE;
    delete process.env.APROOF_SOLANA_DEMO_FAST_RETRY;
    try {
      const kp = Keypair.generate();
      const getBalance = vi.fn().mockResolvedValue(1000);
      const requestAirdrop = vi.fn().mockRejectedValue(new Error("fetch failed"));
      const confirmTransaction = vi.fn();
      const config = {
        rpcUrl: "https://api.devnet.solana.com",
        cluster: "devnet",
        keypairPath: "x",
        keypairPathAbsolute: "x",
        explorerBaseUrl: "https://explorer.solana.com",
        autoCreateDevnetWallet: false,
        autoAirdropDevnet: true,
        minBalanceLamports: 10000000,
        operationalTargetLamports: 10000000,
        airdropMaxRounds: 3,
      };
      await expect(
        ensureDevnetBalanceLamports(
          { getBalance, requestAirdrop, confirmTransaction } as any,
          kp,
          config,
        ),
      ).rejects.toMatchObject({ failureStep: "wallet_funding" });
      expect(requestAirdrop).toHaveBeenCalledTimes(9);
    } finally {
      if (prevDemo === undefined) delete process.env.APROOF_QVAC_DEMO_MODE;
      else process.env.APROOF_QVAC_DEMO_MODE = prevDemo;
      if (prevFast === undefined) delete process.env.APROOF_SOLANA_DEMO_FAST_RETRY;
      else process.env.APROOF_SOLANA_DEMO_FAST_RETRY = prevFast;
    }
  });

  it("auto-airdrop true fails when balance still below minimum after airdrop", async () => {
    const kp = Keypair.generate();
    const getBalance = vi.fn().mockResolvedValueOnce(1000).mockResolvedValue(5000);
    const requestAirdrop = vi.fn().mockResolvedValue("sig");
    const confirmTransaction = vi.fn().mockResolvedValue(undefined);
    const config = {
      rpcUrl: "https://api.devnet.solana.com",
      cluster: "devnet",
      keypairPath: "x",
      keypairPathAbsolute: "x",
      explorerBaseUrl: "https://explorer.solana.com",
      autoCreateDevnetWallet: false,
      autoAirdropDevnet: true,
      minBalanceLamports: 10000000,
      operationalTargetLamports: 10000000,
      airdropMaxRounds: 3,
    };
    await expect(
      ensureDevnetBalanceLamports(
        { getBalance, requestAirdrop, confirmTransaction } as any,
        kp,
        config,
      ),
    ).rejects.toMatchObject({ failureStep: "wallet_funding" });
  });

  it("retries airdrop until an attempt succeeds", async () => {
    const kp = Keypair.generate();
    const getBalance = vi.fn().mockResolvedValueOnce(1000).mockResolvedValueOnce(2000000000);
    const requestAirdrop = vi
      .fn()
      .mockRejectedValueOnce(new Error("busy"))
      .mockRejectedValueOnce(new Error("busy"))
      .mockResolvedValueOnce("sig-ok");
    const confirmTransaction = vi.fn().mockResolvedValue(undefined);
    const config = {
      rpcUrl: "https://api.devnet.solana.com",
      cluster: "devnet",
      keypairPath: "x",
      keypairPathAbsolute: "x",
      explorerBaseUrl: "https://explorer.solana.com",
      autoCreateDevnetWallet: false,
      autoAirdropDevnet: true,
      minBalanceLamports: 10000000,
      operationalTargetLamports: 10000000,
      airdropMaxRounds: 5,
    };
    await ensureDevnetBalanceLamports(
      { getBalance, requestAirdrop, confirmTransaction } as any,
      kp,
      config,
    );
    expect(requestAirdrop).toHaveBeenCalledTimes(3);
    expect(confirmTransaction).toHaveBeenCalledWith("sig-ok", "confirmed");
  });

  it("auto-airdrop surfaces RPC rate limiting (429) without generic funding noise", async () => {
    const kp = Keypair.generate();
    const getBalance = vi.fn().mockResolvedValue(1000);
    const requestAirdrop = vi.fn().mockRejectedValue(new Error("429 Too Many Requests"));
    const confirmTransaction = vi.fn();
    const config = {
      rpcUrl: "https://api.devnet.solana.com",
      cluster: "devnet",
      keypairPath: "x",
      keypairPathAbsolute: "x",
      explorerBaseUrl: "https://explorer.solana.com",
      autoCreateDevnetWallet: false,
      autoAirdropDevnet: true,
      minBalanceLamports: 10000000,
      operationalTargetLamports: 10000000,
      airdropMaxRounds: 3,
    };
    await expect(
      ensureDevnetBalanceLamports(
        { getBalance, requestAirdrop, confirmTransaction } as any,
        kp,
        config,
      ),
    ).rejects.toMatchObject({
      name: "SolanaAnchorRpcError",
      failureStep: "wallet_funding",
    });
  });

  it("uses SOLANA_RPC_URL when set", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aproof-sol-rpc-"));
    try {
      const kpPath = path.join(dir, "anchor-devnet.json");
      const kp = Keypair.generate();
      await writeFile(kpPath, JSON.stringify(Array.from(kp.secretKey)), "utf8");
      const cfg = resolveSolanaDevnetConfig({
        ANCHOR_MODE: "solana-devnet",
        SOLANA_RPC_URL: "https://custom-devnet-rpc.example/rpc",
        SOLANA_CLUSTER: "devnet",
        SOLANA_KEYPAIR_PATH: kpPath,
      });
      expect(cfg.rpcUrl).toBe("https://custom-devnet-rpc.example/rpc");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("requires explicit SOLANA_RPC_URL when blank or whitespace", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "aproof-sol-rpc-def-"));
    try {
      const kpPath = path.join(dir, "anchor-devnet.json");
      const kp = Keypair.generate();
      await writeFile(kpPath, JSON.stringify(Array.from(kp.secretKey)), "utf8");
      expect(() =>
        resolveSolanaDevnetConfig({
          ANCHOR_MODE: "solana-devnet",
          SOLANA_RPC_URL: "   ",
          SOLANA_CLUSTER: "devnet",
          SOLANA_KEYPAIR_PATH: kpPath,
        }),
      ).toThrow(/SOLANA_RPC_URL is required/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("requires SOLANA_RPC_URL when unset", () => {
    expect(() =>
      resolveSolanaDevnetConfig({
        ANCHOR_MODE: "solana-devnet",
        SOLANA_CLUSTER: "devnet",
        SOLANA_KEYPAIR_PATH: "x",
      } as NodeJS.ProcessEnv),
    ).toThrow(/SOLANA_RPC_URL is required/);
  });

  it("rejects mainnet/mainnet-beta cluster", () => {
    expect(() =>
      resolveSolanaDevnetConfig({
        ANCHOR_MODE: "solana-devnet",
        SOLANA_RPC_URL: "https://api.mainnet-beta.solana.com",
        SOLANA_CLUSTER: "mainnet-beta",
        SOLANA_KEYPAIR_PATH: "x",
      }),
    ).toThrow(/must be devnet/);
  });

  it("builds canonical explorer URL", () => {
    expect(buildSolanaExplorerUrl("abc123", "https://explorer.solana.com", "devnet")).toBe(
      "https://explorer.solana.com/tx/abc123?cluster=devnet",
    );
  });

  it("builds canonical memo payload", () => {
    expect(
      buildCanonicalMemoPayload({
        rootHash: "root",
        proofCount: 3,
        createdAtIso: "2026-01-01T00:00:00.000Z",
      }),
    ).toEqual({
      protocol: "aproof",
      anchor_version: "solana-devnet-v1",
      root_hash: "root",
      proof_count: 3,
      subject_scope: "sandbox",
      created_at: "2026-01-01T00:00:00.000Z",
    });
  });

  it("generated keypair path is ignored by git patterns", async () => {
    const rootGitignore = await readFile(path.resolve(process.cwd(), "../.gitignore"), "utf8");
    const repoGitignore = await readFile(path.resolve(process.cwd(), ".gitignore"), "utf8");
    const merged = `${rootGitignore}\n${repoGitignore}`;
    expect(merged).toMatch(/\.local\//);
    expect(merged).toMatch(/anchor-devnet\.json/);
  });
});
