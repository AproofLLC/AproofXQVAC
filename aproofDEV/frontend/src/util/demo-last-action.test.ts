import { describe, expect, it } from "vitest";
import { formatDemoLastActionLine } from "./demo-last-action";

describe("formatDemoLastActionLine", () => {
  it("prepare_reset uses not evaluated when snapshot is empty", () => {
    expect(formatDemoLastActionLine("service", "prepare_reset", null)).toMatch(/not evaluated/);
  });
});
