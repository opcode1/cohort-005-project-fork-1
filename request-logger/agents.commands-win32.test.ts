import { describe, it, expect } from "vitest";
import { resolveChoice } from "./agents";

describe("resolveChoice — commands on win32", () => {
  // A student on native Windows (not WSL, not Git Bash) has no shell that
  // understands `KEY=value bin` — PowerShell reports it as an unrecognized
  // command, which is exactly the report that prompted this. PowerShell's
  // own syntax is one `$env:KEY = 'value'` statement per variable, chained
  // with semicolons.
  const WIN = { port: 8787, platform: "win32" as NodeJS.Platform };

  function winTarget(agent: string, provider?: string) {
    const result = resolveChoice({ agent, provider }, WIN);
    if (result.kind !== "target") {
      throw new Error(
        `expected a target for ${agent}/${provider}, got ${result.kind}`
      );
    }
    return result;
  }

  it("uses PowerShell $env: syntax instead of POSIX VAR=value", () => {
    expect(winTarget("claude-code", "anthropic").command).toBe(
      "$env:ANTHROPIC_BASE_URL = 'http://localhost:8787'; " +
        "$env:ENABLE_TOOL_SEARCH = 'true'; claude"
    );
  });

  it("never prints the POSIX VAR=value form on win32", () => {
    expect(winTarget("claude-code", "anthropic").command).not.toMatch(
      /^ANTHROPIC_BASE_URL=/
    );
  });

  it("uses PowerShell $env: syntax for Claude Code on Vertex AI too", () => {
    expect(winTarget("claude-code", "vertex").command).toBe(
      "$env:ANTHROPIC_VERTEX_BASE_URL = 'http://localhost:8787'; " +
        "$env:ENABLE_TOOL_SEARCH = 'true'; claude"
    );
  });

  it("chains one assignment per variable with semicolons", () => {
    expect(winTarget("copilot").command).toBe(
      "$env:COPILOT_API_URL = 'http://localhost:8787'; copilot"
    );
  });

  it("leaves a command with no env vars unchanged, since there is nothing to rewrite", () => {
    // Pi has no base URL variable at all.
    expect(winTarget("pi", "anthropic").command).toBe("pi");
  });

  it("leaves Codex's flag-based override unchanged", () => {
    // Codex has no env var override — its whole command is a `-c` flag,
    // single-quoted. PowerShell parses a single-quoted literal the same way
    // bash does (no interpolation), so this needs no rewriting.
    expect(winTarget("codex", "openai").command).toBe(
      `codex -c 'openai_base_url="http://localhost:8787/v1"'`
    );
  });
});
