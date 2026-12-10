import path from "node:path";
import { fileURLToPath } from "node:url";
import type { CustomTarget, ResolvedTarget } from "./agents";

/**
 * A resolved target the proxy can actually route to and render: a catalogue
 * ResolvedTarget or a student-typed CustomTarget. The two are used
 * interchangeably everywhere except upstreamConnection (proxy-upstream.ts),
 * the one place their upstream host is found differently.
 */
export type ProxyTarget = ResolvedTarget | CustomTarget;

export const PORT = Number(process.env.PORT ?? 8787);

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const LOG_DIR = path.join(HERE, "logs");
export const STATE_FILE = path.join(HERE, ".agent-choice.json");
