import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertApiProxyTargetIsNotFrontendDevServer,
  FRONTEND_DEV_PORT,
  resolveLocalApiProxyTarget,
} from "../vite.proxy-target";

describe("resolveLocalApiProxyTarget", () => {
  const prev = { ...process.env };

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...prev };
  });

  it("defaults to 127.0.0.1:3000 when APROOF_PORT unset", () => {
    delete process.env.VITE_API_PROXY_TARGET;
    delete process.env.APROOF_PORT;
    expect(resolveLocalApiProxyTarget()).toBe("http://127.0.0.1:3000");
  });

  it("uses VITE_API_PROXY_TARGET when set to backend URL", () => {
    process.env.VITE_API_PROXY_TARGET = "http://127.0.0.1:3000";
    expect(resolveLocalApiProxyTarget()).toBe("http://127.0.0.1:3000");
  });

  it("strict: explicit VITE_API_PROXY_TARGET on Vite dev port throws", () => {
    process.env.VITE_STRICT_API_PROXY = "1";
    process.env.VITE_API_PROXY_TARGET = `http://127.0.0.1:${FRONTEND_DEV_PORT}`;
    expect(() => resolveLocalApiProxyTarget()).toThrow(/5173/);
  });

  it("non-strict: explicit VITE_API_PROXY_TARGET on Vite dev port falls back to :3000 with warning", () => {
    delete process.env.VITE_STRICT_API_PROXY;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env.VITE_API_PROXY_TARGET = `http://127.0.0.1:${FRONTEND_DEV_PORT}`;
    expect(resolveLocalApiProxyTarget()).toBe("http://127.0.0.1:3000");
    expect(warn).toHaveBeenCalled();
  });

  it("warns and uses 3000 when APROOF_PORT equals Vite dev port", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    delete process.env.VITE_API_PROXY_TARGET;
    process.env.APROOF_PORT = String(FRONTEND_DEV_PORT);
    expect(resolveLocalApiProxyTarget()).toBe("http://127.0.0.1:3000");
    expect(warn).toHaveBeenCalled();
  });

  it("throws in strict mode when APROOF_PORT is the frontend dev port", () => {
    delete process.env.VITE_API_PROXY_TARGET;
    process.env.APROOF_PORT = String(FRONTEND_DEV_PORT);
    process.env.VITE_STRICT_API_PROXY = "1";
    expect(() => resolveLocalApiProxyTarget()).toThrow(/matches the Vite dev/);
  });
});

describe("assertApiProxyTargetIsNotFrontendDevServer", () => {
  it("throws for 4173", () => {
    expect(() => assertApiProxyTargetIsNotFrontendDevServer("http://127.0.0.1:4173")).toThrow(/4173/);
  });

  it("allows 3000", () => {
    expect(() => assertApiProxyTargetIsNotFrontendDevServer("http://127.0.0.1:3000")).not.toThrow();
  });
});
