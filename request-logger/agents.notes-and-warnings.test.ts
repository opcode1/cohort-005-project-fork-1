import { describe, it, expect } from "vitest";
import { target } from "./agents.test-helpers";

describe("resolveChoice — notes and warnings", () => {
  it("explains the tool search flag to a Claude Code student", () => {
    expect(target("claude-code", "anthropic").notes.join(" ")).toContain(
      "ENABLE_TOOL_SEARCH"
    );
  });

  it("tells a Vertex AI student that ANTHROPIC_BASE_URL is ignored in Vertex mode", () => {
    const notes = target("claude-code", "vertex").notes.join(" ");
    expect(notes).toContain("ANTHROPIC_VERTEX_BASE_URL");
    expect(notes).toContain("ANTHROPIC_BASE_URL");
    expect(notes).toContain("silently ignored");
  });

  it("tells a Vertex AI student this entry only covers the global region", () => {
    expect(target("claude-code", "vertex").notes.join(" ")).toContain(
      "CLOUD_ML_REGION=global"
    );
  });

  it("tells a Codex student the flag does not touch their config file", () => {
    expect(target("codex", "openai").notes.join(" ")).toContain("config.toml");
  });

  it("tells a Copilot student where the extra documents come from", () => {
    expect(target("copilot").notes.join(" ")).toContain("MCP");
  });

  it("warns a Copilot student that some models write no log", () => {
    expect(target("copilot").warnings.join(" ")).toContain("WebSocket");
  });

  it("tells a Pi student on a ChatGPT subscription to use SSE", () => {
    expect(target("pi", "codex").notes.join(" ")).toContain("SSE");
  });

  it("tells a Pi student that the raw file keeps the compressed bytes", () => {
    expect(target("pi", "codex").notes.join(" ")).toContain(".request.txt");
  });

  it("warns a Gemini student that the two variables are not interchangeable", () => {
    expect(target("gemini", "api-key").warnings.join(" ")).toContain(
      "CODE_ASSIST_ENDPOINT"
    );
  });

  it("tells a Gemini student the Google login is free", () => {
    expect(target("gemini", "google-login").notes.join(" ")).toContain("free");
  });

  it("writes Antigravity CLI's settings file with modelProvider set to gemini", () => {
    const result = target("antigravity", "api-key");
    expect(result.setup).toHaveLength(1);
    expect(result.setup[0].path).toBe(
      "~/.gemini/antigravity-cli/settings.json"
    );
    expect(result.setup[0].body).toContain('"modelProvider": "gemini"');
  });

  it("tells an Antigravity CLI student to also export GEMINI_API_KEY", () => {
    expect(target("antigravity", "api-key").notes.join(" ")).toContain(
      "GEMINI_API_KEY"
    );
  });

  it("warns an Antigravity CLI student that the account sign-in route is not covered", () => {
    expect(target("antigravity", "api-key").warnings.join(" ")).toContain(
      "sign-in"
    );
  });
});
