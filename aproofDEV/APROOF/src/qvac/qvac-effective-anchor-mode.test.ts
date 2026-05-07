import { describe, expect, it } from "vitest";
import {
  resolveCoordinatorEffectiveAnchorMode,
  resolveEffectiveQvacAnchorMode,
  resolveQvacDemoMode,
  qvacDemoUsesShortLocalAnchorBudget,
} from "./qvac-demo-mode-env.js";
import {
  QVAC_SANDBOX_BASELINE_ID,
  QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY,
  qvacSandboxSubjectInternalId,
} from "./qvac-sandbox-constants.js";

const testEnvId = "22222222-2222-4222-8222-222222222222";

describe("resolveEffectiveQvacAnchorMode", () => {
  it("local demo + ANCHOR_MODE=solana-devnet still reports local_sandbox (QVAC presentation transport)", () => {
    expect(
      resolveEffectiveQvacAnchorMode({
        ...process.env,
        APROOF_QVAC_DEMO_MODE: "local",
        ANCHOR_MODE: "solana-devnet",
      }),
    ).toBe("local_sandbox");
  });

  it("local demo + mock anchor resolves to local_sandbox", () => {
    expect(
      resolveEffectiveQvacAnchorMode({
        ...process.env,
        APROOF_QVAC_DEMO_MODE: "local",
        ANCHOR_MODE: "mock",
      }),
    ).toBe("local_sandbox");
  });

  it("devnet demo always maps to solana_devnet effective transport", () => {
    expect(resolveEffectiveQvacAnchorMode({ ...process.env, APROOF_QVAC_DEMO_MODE: "devnet" })).toBe(
      "solana_devnet",
    );
  });

  it("sandbox demo label uses local_sandbox transport (no devnet RPC)", () => {
    expect(resolveEffectiveQvacAnchorMode({ ...process.env, APROOF_QVAC_DEMO_MODE: "sandbox" })).toBe(
      "local_sandbox",
    );
  });

  it("unset demo + ANCHOR_MODE=solana-devnet is still local_sandbox for QVAC integration flag", () => {
    const env = { ...process.env } as NodeJS.ProcessEnv;
    delete env.APROOF_QVAC_DEMO_MODE;
    env.ANCHOR_MODE = "solana-devnet";
    expect(resolveEffectiveQvacAnchorMode(env)).toBe("local_sandbox");
  });

  it("unset demo + no anchor uses local_sandbox", () => {
    const env = { ...process.env } as NodeJS.ProcessEnv;
    delete env.APROOF_QVAC_DEMO_MODE;
    env.ANCHOR_MODE = "mock";
    expect(resolveEffectiveQvacAnchorMode(env)).toBe("local_sandbox");
  });
});

describe("resolveCoordinatorEffectiveAnchorMode", () => {
  const subj = (overrides: Partial<{ externalKey: string | null; id: string; environmentId: string }>) => ({
    externalKey: null as string | null,
    id: "generic-subject-uuid",
    environmentId: testEnvId,
    ...overrides,
  });

  it("QVAC sandbox subject + local demo uses local_sandbox even when ANCHOR_MODE=solana-devnet", () => {
    expect(
      resolveCoordinatorEffectiveAnchorMode(subj({ externalKey: QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY }), {
        ...process.env,
        APROOF_QVAC_DEMO_MODE: "local",
        ANCHOR_MODE: "solana-devnet",
      }),
    ).toBe("local_sandbox");
  });

  it("QVAC deterministic subject UUID + null external_key still routes to local_sandbox", () => {
    const qvacId = qvacSandboxSubjectInternalId(testEnvId);
    expect(
      resolveCoordinatorEffectiveAnchorMode(subj({ id: qvacId, externalKey: null }), {
        ...process.env,
        APROOF_QVAC_DEMO_MODE: "local",
        ANCHOR_MODE: "solana-devnet",
      }),
    ).toBe("local_sandbox");
  });

  it("QVAC sandbox subject + sandbox demo label uses local_sandbox with ANCHOR_MODE=solana-devnet", () => {
    expect(
      resolveCoordinatorEffectiveAnchorMode(subj({ externalKey: QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY }), {
        ...process.env,
        APROOF_QVAC_DEMO_MODE: "sandbox",
        ANCHOR_MODE: "solana-devnet",
      }),
    ).toBe("local_sandbox");
  });

  it("QVAC deterministic UUID + unset demo uses local_sandbox with ANCHOR_MODE=solana-devnet", () => {
    const qvacId = qvacSandboxSubjectInternalId(testEnvId);
    const env = { ...process.env } as NodeJS.ProcessEnv;
    delete env.APROOF_QVAC_DEMO_MODE;
    env.ANCHOR_MODE = "solana-devnet";
    expect(resolveCoordinatorEffectiveAnchorMode(subj({ id: qvacId, externalKey: null }), env)).toBe("local_sandbox");
  });

  it("QVAc hints — hardwired baseline flags a generic uuid as sandbox subject", () => {
    expect(
      resolveCoordinatorEffectiveAnchorMode(
        subj({ externalKey: null, id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }),
        { ...process.env, ANCHOR_MODE: "solana-devnet" },
        { qvacHardwiredBaseline: true },
      ),
    ).toBe("local_sandbox");
  });

  it("QVAc hints — sandbox environment name + model_runtime qvac marks subject", () => {
    expect(
      resolveCoordinatorEffectiveAnchorMode(
        subj({ externalKey: null }),
        { ...process.env, ANCHOR_MODE: "solana-devnet" },
        { environmentName: "Sandbox", modelRuntime: "qvac" },
      ),
    ).toBe("local_sandbox");
  });

  it("QVAc hints — baseline_id matches hardwired sandbox baseline", () => {
    expect(
      resolveCoordinatorEffectiveAnchorMode(
        subj({ externalKey: null }),
        { ...process.env, ANCHOR_MODE: "solana-devnet" },
        { baselineId: QVAC_SANDBOX_BASELINE_ID },
      ),
    ).toBe("local_sandbox");
  });

  it("non-QVAC subject + solana-devnet uses solana_devnet", () => {
    expect(
      resolveCoordinatorEffectiveAnchorMode(subj({ externalKey: "other_service" }), {
        ...process.env,
        ANCHOR_MODE: "solana-devnet",
      }),
    ).toBe("solana_devnet");
  });

  it("QVAC sandbox subject + devnet demo uses solana_devnet", () => {
    expect(
      resolveCoordinatorEffectiveAnchorMode(subj({ externalKey: QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY }), {
        ...process.env,
        APROOF_QVAC_DEMO_MODE: "devnet",
        ANCHOR_MODE: "solana-devnet",
      }),
    ).toBe("solana_devnet");
  });
});

describe("resolveQvacDemoMode", () => {
  it("reports sandbox label", () => {
    expect(resolveQvacDemoMode({ ...process.env, APROOF_QVAC_DEMO_MODE: "sandbox" })).toBe("sandbox");
  });
});

describe("qvacDemoUsesShortLocalAnchorBudget", () => {
  it("includes sandbox demo label", () => {
    expect(qvacDemoUsesShortLocalAnchorBudget({ ...process.env, APROOF_QVAC_DEMO_MODE: "sandbox" })).toBe(true);
  });
});
