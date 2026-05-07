import { describe, expect, it } from "vitest";
import { ApiError } from "../api/client";

describe("demo shell error surfacing", () => {
  it("ApiError carries full UNAUTHORIZED message for toasts", () => {
    const msg =
      "Missing or expired aproof_session. Start a sandbox session first or use the Vite proxy so cookies stay same-origin.";
    const e = new ApiError(401, "UNAUTHORIZED", msg, "/sandbox/reset");
    expect(e.message).toBe(msg);
    expect(e.code).toBe("UNAUTHORIZED");
  });
});
