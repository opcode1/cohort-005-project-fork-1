import { describe, expect, it } from "vitest";

import {
  estimateTokens,
  findOverBudget,
  formatReport,
  TOKEN_BUDGET,
} from "./token-budget";

const BUDGET_IN_BYTES = TOKEN_BUDGET * 4;

function textFile(path: string, byteLength: number) {
  return { path, content: Buffer.alloc(byteLength, "a") };
}

describe("estimateTokens", () => {
  it("counts four bytes as one token, rounding up", () => {
    expect(estimateTokens(8)).toBe(2);
    expect(estimateTokens(9)).toBe(3);
  });
});

describe("findOverBudget", () => {
  it("passes a file exactly at the budget", () => {
    expect(
      findOverBudget([textFile("app/lib/at.ts", BUDGET_IN_BYTES)])
    ).toEqual([]);
  });

  it("reports a file one token over the budget", () => {
    expect(
      findOverBudget([textFile("app/lib/over.ts", BUDGET_IN_BYTES + 1)])
    ).toEqual([{ path: "app/lib/over.ts", tokens: TOKEN_BUDGET + 1 }]);
  });

  it("skips lockfiles, generated migrations and installed skills", () => {
    const exempt = [
      "package-lock.json",
      "drizzle/meta/0014_snapshot.json",
      "drizzle/0014_some_name.sql",
      ".agents/skills/tdd/SKILL.md",
    ].map((path) => textFile(path, BUDGET_IN_BYTES * 2));

    expect(findOverBudget(exempt)).toEqual([]);
  });

  it("skips binary files", () => {
    const image = {
      path: "public/hero.png",
      content: Buffer.concat([
        Buffer.from([0x89, 0x50, 0x00]),
        Buffer.alloc(BUDGET_IN_BYTES * 2),
      ]),
    };

    expect(findOverBudget([image])).toEqual([]);
  });
});

describe("formatReport", () => {
  it("lists each file with how many pieces it needs", () => {
    const report = formatReport([
      { path: "app/lib/big.server.ts", tokens: 12_000 },
    ]);

    expect(report).toContain(
      "app/lib/big.server.ts  ~12,000 tokens, split into at least 3 files"
    );
  });

  it("gives guidance only for the kinds of file that are over", () => {
    const report = formatReport([
      { path: "app/routes/instructor.tsx", tokens: 9000 },
      { path: "app/lib/refunds.server.test.ts", tokens: 6000 },
    ]);

    expect(report).toContain("- Route module:");
    expect(report).toContain("- Test file:");
    expect(report).not.toContain("- Markdown:");
  });

  it("gives route guidance once for several routes", () => {
    const report = formatReport([
      { path: "app/routes/a.tsx", tokens: 6000 },
      { path: "app/routes/b.tsx", tokens: 6000 },
    ]);

    expect(report.match(/- Route module:/g)).toHaveLength(1);
  });
});
