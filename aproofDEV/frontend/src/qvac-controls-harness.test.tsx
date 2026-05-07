import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiError } from "./api/client";
import { QVAC_SANDBOX_TEMPLATE_ID } from "./constants/qvac-sandbox-api";
import { useDemoShellOrchestration } from "./hooks/useDemoShellOrchestration";
import { useSandboxReset } from "./hooks/useSandboxReset";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function wrapper(qc: QueryClient) {
  return function W({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  };
}

function jsonResponse(obj: unknown, status: number, headers?: Record<string, string>) {
  const h = new Headers({ "content-type": "application/json", ...headers });
  return new Response(JSON.stringify(obj), { status, headers: h });
}

describe("QVAC controls → POST /sandbox/reset contract", () => {
  it("Run Clean / Failure / Reset send exact QVAC bodies; credentials include; no legacy fields", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const calls: Array<{ url: string; init?: RequestInit }> = [];

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      calls.push({ url, init });
      if (url.endsWith("/auth/session")) {
        return jsonResponse(
          {
            user_id: "u1",
            organization_id: "o1",
            environment_id: "e1",
            environment: "testnet",
            environment_mode: "testnet",
            has_subject: true,
            subject_id: "sub-1",
            expires_at: new Date().toISOString(),
          },
          200,
        );
      }
      if (url.endsWith("/sandbox/reset")) {
        return jsonResponse(
          {
            ok: true,
            primary_subject_id: "sub-1",
            subject_ids: ["sub-1"],
            subject_ids_by_rail: { qvac: { subject_id: "sub-1", rail: "qvac_local_ai_runtime" } },
          },
          200,
        );
      }
      if (url.includes("/subjects/sub-1/overview")) {
        return jsonResponse(
          {
            subject_header: { subject_id: "sub-1" },
            status_strip: { total_events: 0, total_proofs: 0, active_failures: 0 },
            latest_proof_snapshot: { proof_id: null, status: null },
          },
          200,
        );
      }
      return jsonResponse({}, 404);
    });

    const { result } = renderHook(
      () =>
        useDemoShellOrchestration({
          demoRail: "model",
          subjectId: "sub-1",
          onSubjectChange: () => {},
          setActiveTab: () => {},
          bumpDetailPane: () => {},
        }),
      { wrapper: wrapper(qc) },
    );

    await act(async () => {
      await result.current.runQvacCleanProof();
    });

    const resetCalls = calls.filter((c) => c.url.includes("/sandbox/reset"));
    expect(resetCalls.length).toBeGreaterThanOrEqual(1);
    const cleanInit = resetCalls[0]!.init!;
    expect(cleanInit.credentials).toBe("include");
    expect(JSON.parse(String(cleanInit.body))).toEqual({
      template: QVAC_SANDBOX_TEMPLATE_ID,
      demo_action: "clean_proof",
    });
    expect(cleanInit.body).not.toMatch(/demo_all_rails/);
    expect(cleanInit.body).not.toMatch(/demo_rail/);

    await act(async () => {
      await result.current.runQvacFailureProof();
    });
    const lastFail = [...calls].reverse().find((c) => c.url.includes("/sandbox/reset"));
    expect(JSON.parse(String(lastFail!.init!.body))).toEqual({
      template: QVAC_SANDBOX_TEMPLATE_ID,
      demo_action: "failure_proof",
    });

    await act(async () => {
      await result.current.runQvacRuntimeUpgrade();
    });
    const lastUpgrade = [...calls].reverse().find((c) => c.url.includes("/sandbox/reset"));
    expect(JSON.parse(String(lastUpgrade!.init!.body))).toEqual({
      template: QVAC_SANDBOX_TEMPLATE_ID,
      demo_action: "runtime_upgrade",
    });

    await act(async () => {
      await result.current.runResetDemo();
    });
    const lastReset = [...calls].reverse().find((c) => c.url.includes("/sandbox/reset"));
    expect(JSON.parse(String(lastReset!.init!.body))).toEqual({
      template: QVAC_SANDBOX_TEMPLATE_ID,
      demo_action: "prepare_only",
    });
  });

  it("QVAC scenario runs do not bump shell reset epoch; Reset Demo bumps once", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const bumpDetailPane = vi.fn();
    fetchMock.mockImplementation(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/session")) {
        return jsonResponse(
          {
            user_id: "u1",
            organization_id: "o1",
            environment_id: "e1",
            environment: "testnet",
            environment_mode: "testnet",
            has_subject: true,
            subject_id: "sub-1",
            expires_at: new Date().toISOString(),
          },
          200,
        );
      }
      if (url.endsWith("/sandbox/reset")) {
        return jsonResponse(
          {
            ok: true,
            primary_subject_id: "sub-1",
            subject_ids: ["sub-1"],
            qvac_demo_primary_proof_id: "proof-latest",
            subject_ids_by_rail: { qvac: { subject_id: "sub-1", rail: "qvac_local_ai_runtime" } },
          },
          200,
        );
      }
      if (url.includes("/subjects/sub-1/overview")) {
        return jsonResponse(
          {
            subject_header: { subject_id: "sub-1" },
            status_strip: { total_events: 0, total_proofs: 0, active_failures: 0 },
            latest_proof_snapshot: { proof_id: null, status: null },
          },
          200,
        );
      }
      return jsonResponse({}, 404);
    });

    const { result } = renderHook(
      () =>
        useDemoShellOrchestration({
          demoRail: "model",
          subjectId: "sub-1",
          onSubjectChange: () => {},
          setActiveTab: () => {},
          bumpDetailPane,
        }),
      { wrapper: wrapper(qc) },
    );

    await act(async () => {
      await result.current.runQvacCleanProof();
    });
    await act(async () => {
      await result.current.runQvacFailureProof();
    });
    await act(async () => {
      await result.current.runQvacRuntimeUpgrade();
    });
    expect(bumpDetailPane).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.runResetDemo();
    });
    expect(bumpDetailPane.mock.calls.length).toBe(1);
  });

  it("400 JSON from /sandbox/reset is exposed on ApiError (useSandboxReset)", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/sandbox/reset")) {
        return jsonResponse(
          { error: { code: "INVALID_BODY", message: "Proxy saw empty JSON body." } },
          400,
        );
      }
      return jsonResponse({}, 404);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useSandboxReset(), { wrapper: wrapper(qc) });

    let err: unknown;
    await act(async () => {
      try {
        await result.current.mutateAsync({ mode: "qvac_sandbox", demo_action: "clean_proof" });
      } catch (e) {
        err = e;
      }
    });
    expect(err).toBeInstanceOf(ApiError);
    const ae = err as ApiError;
    expect(ae.status).toBe(400);
    expect(ae.code).toBe("INVALID_BODY");
    expect(ae.message).toContain("Proxy saw empty JSON body");
    expect(ae.details?.responseJson).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: "INVALID_BODY", message: expect.any(String) }),
      }),
    );
  });

  it("500 QVAC_SANDBOX_RESET_FAILED exposes error.code and error.stage on ApiError", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/sandbox/reset")) {
        return jsonResponse(
          {
            ok: false,
            error: {
              code: "QVAC_SANDBOX_RESET_FAILED",
              message: "sandbox ingest failed: mapping_missing",
              stage: "process_event",
              template: QVAC_SANDBOX_TEMPLATE_ID,
              demo_action: "clean_proof",
            },
          },
          500,
        );
      }
      return jsonResponse({}, 404);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useSandboxReset(), { wrapper: wrapper(qc) });

    let err: unknown;
    await act(async () => {
      try {
        await result.current.mutateAsync({ mode: "qvac_sandbox", demo_action: "clean_proof" });
      } catch (e) {
        err = e;
      }
    });
    expect(err).toBeInstanceOf(ApiError);
    const ae = err as ApiError;
    expect(ae.status).toBe(500);
    expect(ae.code).toBe("QVAC_SANDBOX_RESET_FAILED");
    expect(ae.message).toContain("sandbox ingest failed");
    expect(ae.details?.responseJson).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({
          code: "QVAC_SANDBOX_RESET_FAILED",
          stage: "process_event",
          demo_action: "clean_proof",
        }),
      }),
    );
  });
});
