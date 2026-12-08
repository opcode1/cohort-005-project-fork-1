import { describe, it, expect } from "vitest";
import { target } from "./agents.test-helpers";

describe("resolveChoice — commands", () => {
  it("turns tool search back on for Claude Code", () => {
    expect(target("claude-code", "anthropic").command).toContain(
      "ENABLE_TOOL_SEARCH=true"
    );
  });

  it("uses the plain variable name, not the prefixed one", () => {
    expect(target("claude-code", "anthropic").command).not.toContain(
      "CLAUDE_CODE_ENABLE_TOOL_SEARCH"
    );
  });

  it("sets the base URL for Claude Code", () => {
    expect(target("claude-code", "anthropic").command).toBe(
      "ANTHROPIC_BASE_URL=http://localhost:8787 ENABLE_TOOL_SEARCH=true claude"
    );
  });

  it("sets the Vertex base URL variable for Claude Code on Vertex AI, not the plain Anthropic one", () => {
    // ANTHROPIC_BASE_URL is silently ignored once Claude Code is in Vertex
    // mode (CLAUDE_CODE_USE_VERTEX=1) — this is the whole reason the two
    // providers need different env vars.
    expect(target("claude-code", "vertex").command).toBe(
      "ANTHROPIC_VERTEX_BASE_URL=http://localhost:8787 ENABLE_TOOL_SEARCH=true claude"
    );
  });

  it("never puts the plain Anthropic variable in the Vertex command", () => {
    expect(target("claude-code", "vertex").command).not.toContain(
      "ANTHROPIC_BASE_URL=http://localhost:8787 "
    );
  });

  it("sets the base URL for Codex on an API key", () => {
    // Codex 0.133.0 has no OPENAI_BASE_URL. The flag is the only door.
    expect(target("codex", "openai").command).toBe(
      `codex -c 'openai_base_url="http://localhost:8787/v1"'`
    );
  });

  it("sets the base URL for Codex on a ChatGPT subscription", () => {
    expect(target("codex", "chatgpt").command).toBe(
      `codex -c 'openai_base_url="http://localhost:8787/backend-api/codex"'`
    );
  });

  it("never tells a Codex student to use the variable that was removed", () => {
    expect(target("codex", "openai").command).not.toContain("OPENAI_BASE_URL");
    expect(target("codex", "chatgpt").command).not.toContain("OPENAI_BASE_URL");
  });

  it("uses Copilot's own variable", () => {
    expect(target("copilot").command).toContain("COPILOT_API_URL=");
  });

  it("does not change how a Copilot student runs their agent", () => {
    // The built-in MCP servers are part of what Copilot really sends. Turning
    // them off would make the capture tidier and less true.
    expect(target("copilot").command).toBe(
      "COPILOT_API_URL=http://localhost:8787 copilot"
    );
  });

  it("carries the suffix through into the OpenCode command", () => {
    expect(target("opencode", "anthropic").command).toBe(
      "ANTHROPIC_BASE_URL=http://localhost:8787/v1 opencode"
    );
  });

  it("uses the Code Assist variable for a Gemini Google login", () => {
    expect(target("gemini", "google-login").command).toBe(
      "CODE_ASSIST_ENDPOINT=http://localhost:8787 gemini"
    );
  });

  it("uses the other variable for a Gemini API key", () => {
    expect(target("gemini", "api-key").command).toBe(
      "GOOGLE_GEMINI_BASE_URL=http://localhost:8787 gemini"
    );
  });

  it("does not mix the two Gemini variables", () => {
    expect(target("gemini", "api-key").command).not.toContain(
      "CODE_ASSIST_ENDPOINT"
    );
    expect(target("gemini", "google-login").command).not.toContain(
      "GOOGLE_GEMINI_BASE_URL"
    );
  });

  it("runs agy, not gemini, for Antigravity CLI", () => {
    expect(target("antigravity", "api-key").command).toBe(
      "GOOGLE_GEMINI_BASE_URL=http://localhost:8787 agy"
    );
  });

  it("gives Pi a bare command, because Pi has no base URL variable", () => {
    expect(target("pi", "anthropic").command).toBe("pi");
  });
});
