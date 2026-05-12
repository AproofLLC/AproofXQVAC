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
  it("ANCHOR_MODE=solana-devnet maps to solana_devnet (including for QVAC integration flag)", () => {
    expect(
      resolveEffectiveQvacAnchorMode({
        ...process.env,
        APROOF_QVAC_DEMO_MODE: "local",
        ANCHOR_MODE: "solana-devnet",
      }),
    ).toBe("solana_devnet");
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
    expect(resolveEffectiveQvacAnchorMode({ ...process.env, APROOF_QVAC_DEMO_MODE: "devnet" })).toBe("solana_devnet");
  });

  it("sandbox demo label uses local_sandbox when anchor is not devnet", () => {
    expect(resolveEffectiveQvacAnchorMode({ ...process.env, APROOF_QVAC_DEMO_MODE: "sandbox" })).toBe("local_sandbox");
  });

  it("unset demo + ANCHOR_MODE=solana-devnet is solana_devnet", () => {
    const env = { ...process.env } as NodeJS.ProcessEnv;
    delete env.APROOF_QVAC_DEMO_MODE;
    env.ANCHOR_MODE = "solana-devnet";
    expect(resolveEffectiveQvacAnchorMode(env)).toBe("solana_devnet");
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

  it("QVAC sandbox subject + local demo uses solana_devnet when ANCHOR_MODE=solana-devnet", () => {
    expect(
      resolveCoordinatorEffectiveAnchorMode(subj({ externalKey: QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY }), {
        ...process.env,
        APROOF_QVAC_DEMO_MODE: "local",
        ANCHOR_MODE: "solana-devnet",
      }),
    ).toBe("solana_devnet");
  });

  it("QVAC deterministic subject UUID + null external_key + solana-devnet uses solana_devnet", () => {
    const qvacId = qvacSandboxSubjectInternalId(testEnvId);
    expect(
      resolveCoordinatorEffectiveAnchorMode(subj({ id: qvacId, externalKey: null }), {
        ...process.env,
        APROOF_QVAC_DEMO_MODE: "local",
        ANCHOR_MODE: "solana-devnet",
      }),
    ).toBe("solana_devnet");
  });

  it("QVAC sandbox subject + sandbox demo label still uses solana_devnet when ANCHOR_MODE=solana-devnet", () => {
    expect(
      resolveCoordinatorEffectiveAnchorMode(subj({ externalKey: QVAC_SANDBOX_SUBJECT_EXTERNAL_KEY }), {
        ...process.env,
        APROOF_QVAC_DEMO_MODE: "sandbox",
        ANCHOR_MODE: "solana-devnet",
      }),
    ).toBe("solana_devnet");
  });

  it("QVAC deterministic UUID + unset demo uses solana_devnet with ANCHOR_MODE=solana-devnet", () => {
    const qvacId = qvacSandboxSubjectInternalId(testEnvId);
    const env = { ...process.env } as NodeJS.ProcessEnv;
    delete env.APROOF_QVAC_DEMO_MODE;
    env.ANCHOR_MODE = "solana-devnet";
    expect(resolveCoordinatorEffectiveAnchorMode(subj({ id: qvacId, externalKey: null }), env)).toBe("solana_devnet");
  });

  it("QVAc hints — hardwired baseline + solana-devnet uses solana_devnet", () => {
    expect(
      resolveCoordinatorEffectiveAnchorMode(
        subj({ externalKey: null, id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }),
        { ...process.env, ANCHOR_MODE: "solana-devnet" },
        { qvacHardwiredBaseline: true },
      ),
    ).toBe("solana_devnet");
  });

  it("QVAc hints — sandbox environment name + model_runtime qvac + solana-devnet uses solana_devnet", () => {
    expect(
      resolveCoordinatorEffectiveAnchorMode(
        subj({ externalKey: null }),
        { ...process.env, ANCHOR_MODE: "solana-devnet" },
        { environmentName: "Sandbox", modelRuntime: "qvac" },
      ),
    ).toBe("solana_devnet");
  });

  it("QVAc hints — baseline_id matches hardwired sandbox baseline + solana-devnet uses solana_devnet", () => {
    expect(
      resolveCoordinatorEffectiveAnchorMode(
        subj({ externalKey: null }),
        { ...process.env, ANCHOR_MODE: "solana-devnet" },
        { baselineId: QVAC_SANDBOX_BASELINE_ID },
      ),
    ).toBe("solana_devnet");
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
