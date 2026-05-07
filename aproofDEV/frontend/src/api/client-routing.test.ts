import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch, resolveRequestUrlWithEnv } from "./client";
import { SANDBOX_RESET_PATH, SANDBOX_SESSION_PATH } from "./sandbox-paths";

describe("api client routing (sandbox + backend base)", () => {
  it("uses path-only URLs when VITE_API_BASE_URL is unset (Vite proxy / same SPA origin, not window origin concatenation)", () => {
    expect(resolveRequestUrlWithEnv(SANDBOX_RESET_PATH, {})).toBe("/sandbox/reset");
    expect(resolveRequestUrlWithEnv(SANDBOX_SESSION_PATH, {})).toBe("/sandbox/session");
    expect(resolveRequestUrlWithEnv("subjects/x", {})).toBe("/subjects/x");
  });

  it("prefixes with configured API base when VITE_API_BASE_URL is set", () => {
    const base = "http://127.0.0.1:3000";
    expect(resolveRequestUrlWithEnv(SANDBOX_RESET_PATH, { VITE_API_BASE_URL: base })).toBe(
      "http://127.0.0.1:3000/sandbox/reset",
    );
    expect(resolveRequestUrlWithEnv(SANDBOX_RESET_PATH, { VITE_API_BASE_URL: `${base}/` })).toBe(
      "http://127.0.0.1:3000/sandbox/reset",
    );
  });

  it("apiFetch calls fetch with path-only URL by default (not http://127.0.0.1:5173/...)", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await apiFetch(SANDBOX_RESET_PATH, {
      method: "POST",
      body: JSON.stringify({ template: "qvac_sandbox_demo", demo_action: "clean_proof" }),
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = fetchMock.mock.calls[0]![0] as string;
    expect(url).toBe(SANDBOX_RESET_PATH);
    expect(url.startsWith("http://127.0.0.1:5173")).toBe(false);
    expect(url).not.toContain(":5173");
    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    expect(init.credentials).toBe("include");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });
});
