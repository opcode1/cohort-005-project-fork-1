import type http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { renderMarkdown } from "./render";
import { shouldLogRequest } from "./agents";
import {
  BURST_THRESHOLD,
  BURST_WINDOW_MS,
  burstKey,
  trackBurst,
  type BurstState,
} from "./proxy-burst";
import { bold, dim } from "./proxy-banner";
import { LOG_DIR, type ProxyTarget } from "./proxy-settings";

interface Capture {
  base: string;
  target: ProxyTarget;
  timestamp: string;
  method: string;
  path: string;
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  requestBody: Buffer;
  requestEncoding?: string;
  responseRaw: string;
}

/** Module-level on purpose: one guard for the whole process, the same as LOG_DIR. */
let burstState: BurstState | null = null;

export function writeCapture(c: Capture): void {
  const label = c.target.agentLabel;

  if (!shouldLogRequest(c.method, c.path, c.target.renderer)) {
    console.log(
      dim(
        `[request-logger] ${label}  ${c.method} ${c.path} -> ${c.statusCode}  (housekeeping, not logged)`
      )
    );
    return;
  }

  const burst = trackBurst(
    burstState,
    burstKey(c.method, c.path, c.statusCode),
    Date.now()
  );
  burstState = burst.state;

  if (burst.justDetected) {
    console.warn("");
    console.warn(
      `[request-logger] ${label}  ${c.method} ${c.path} -> ${c.statusCode} has repeated ` +
        `${BURST_THRESHOLD}+ times in under ${BURST_WINDOW_MS / 1000}s.`
    );
    console.warn(
      "[request-logger] That is almost always your agent retrying a failing call with no " +
        "backoff, not real traffic — a wrong scheme (http:// where the provider needs " +
        "https://), a bad model ID, or bad credentials are the usual causes. Further " +
        "repeats of this exact call are forwarded but not written to disk until it stops."
    );
    console.warn("");
  }

  if (burst.suppressed) {
    // Still a whole capture every 500, so a burst that runs for a while stays visible
    // without going back to writing one file per repeat.
    if (burst.state.count % 500 === 0) {
      console.log(
        dim(
          `[request-logger] ${label}  ${c.method} ${c.path} -> ${c.statusCode}  (${burst.state.count} repeats suppressed so far)`
        )
      );
    }
    return;
  }

  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    // The raw file keeps the bytes exactly as they arrived, so the request can
    // still be replayed. Only the .md is decoded.
    fs.writeFileSync(
      path.join(LOG_DIR, `${c.base}.request.txt`),
      c.requestBody
    );
    fs.writeFileSync(
      path.join(LOG_DIR, `${c.base}.response.txt`),
      c.responseRaw
    );
    fs.writeFileSync(
      path.join(LOG_DIR, `${c.base}.md`),
      renderMarkdown({
        agent: label,
        renderer: c.target.renderer,
        timestamp: c.timestamp,
        method: c.method,
        path: c.path,
        statusCode: c.statusCode,
        headers: c.headers,
        requestBody: c.requestBody,
        requestEncoding: c.requestEncoding,
        responseRaw: c.responseRaw,
      })
    );
    console.log(
      `${dim(`[request-logger] ${label}  ${c.method} ${c.path} ->`)} ${c.statusCode}  ${bold(
        `logs/${c.base}.md`
      )}`
    );
  } catch (err) {
    console.error(
      `[request-logger] failed to write logs: ${(err as Error).message}`
    );
  }
}
