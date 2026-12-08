/**
 * agents.ts — the catalogue of coding agents the request-logger can proxy.
 *
 * This module is the single source of truth for every per-agent fact:
 *  - which upstream host that agent's traffic must go to,
 *  - which renderer reads that wire format,
 *  - the exact command to run, correct by construction.
 *
 * Nothing else in the tool decides these things. The wizard reads the catalogue
 * to build its questions, the proxy reads the resolved target to route and to
 * render, and the startup banner prints the resolved command. Because the facts
 * are data rather than prose, they can be tested — and they cannot silently rot
 * the way a README does.
 *
 * Adding an eighth agent should be one entry here and nothing else.
 *
 * Not every student's setup fits a catalogue entry, though — a local model
 * server or a small provider has no fixed host to hard-code. For those, the
 * wizard offers "Custom base URL" wherever it offers a provider, and builds a
 * CustomTarget from what the student types instead of looking one up. See
 * resolveCustomTarget in agents-custom.ts.
 */

export type {
  AgentChoice,
  AgentRefusal,
  CustomTarget,
  RendererId,
  ResolvedTarget,
  Resolution,
  ResolveError,
  SetupFile,
  SetupRequest,
} from "./agents-types";
export {
  CUSTOM_ID,
  CUSTOM_LABEL,
  ISSUE_URL,
  OTHER_ID,
  OTHER_LABEL,
  WIRE_FORMAT_OPTIONS,
} from "./agents-types";
export type { AgentSummary, ProviderSummary } from "./agents-list";
export { agentProviders, listAgents, listProviders } from "./agents-list";
export { shouldLogRequest } from "./agents-should-log";
export { customTargetNeedsModel } from "./agents-custom";
export { resolveChoice } from "./agents-resolve";
