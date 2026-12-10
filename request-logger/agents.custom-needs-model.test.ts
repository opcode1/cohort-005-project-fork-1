import { describe, it, expect } from "vitest";
import { customTargetNeedsModel } from "./agents";

describe("customTargetNeedsModel", () => {
  it("needs a model for Pi on every wire format", () => {
    expect(customTargetNeedsModel("pi", "openai")).toBe(true);
    expect(customTargetNeedsModel("pi", "anthropic")).toBe(true);
    expect(customTargetNeedsModel("pi", "raw")).toBe(true);
  });

  it("needs a model for OpenCode only on the OpenAI-compatible wire format", () => {
    expect(customTargetNeedsModel("opencode", "openai")).toBe(true);
    expect(customTargetNeedsModel("opencode", "anthropic")).toBe(false);
    expect(customTargetNeedsModel("opencode", "raw")).toBe(false);
  });

  it("needs no model for any other agent, on any wire format", () => {
    for (const renderer of ["openai", "anthropic", "raw"] as const) {
      expect(customTargetNeedsModel("codex", renderer)).toBe(false);
      expect(customTargetNeedsModel("claude-code", renderer)).toBe(false);
      expect(customTargetNeedsModel("omp", renderer)).toBe(false);
    }
  });
});
