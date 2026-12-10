import { describe, expect, it } from "vitest";
import { toSlug } from "../index";

describe("toSlug", () => {
  it("lowercases words and joins them with hyphens", () => {
    expect(toSlug("Deep Modules, Explained!")).toBe("deep-modules-explained");
  });

  it("never starts or ends with a hyphen", () => {
    expect(toSlug("  -- Hello --  ")).toBe("hello");
  });
});
