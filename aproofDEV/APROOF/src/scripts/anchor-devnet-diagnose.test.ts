import { describe, expect, it, vi } from "vitest";
import { anchorDevnetDiagnoseMain } from "./anchor-devnet-diagnose.js";

describe("anchorDevnetDiagnoseMain", () => {
  it("prints ANCHOR_MODE and skips on-chain memo when not solana-devnet", async () => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(" "));
    });
    await anchorDevnetDiagnoseMain({ ...process.env, ANCHOR_MODE: "mock" });
    spy.mockRestore();
    expect(lines.some((l) => l.includes("ANCHOR_MODE=mock"))).toBe(true);
    expect(lines.some((l) => l.includes("On-chain memo probe skipped"))).toBe(true);
  });
});
