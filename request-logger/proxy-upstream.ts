import http from "node:http";
import https from "node:https";
import type { Duplex } from "node:stream";
import { dim } from "./proxy-banner";
import { writeCapture } from "./proxy-capture";
import type { ProxyTarget } from "./proxy-settings";

// ---------------------------------------------------------------------------
// Proxying
// ---------------------------------------------------------------------------

/** Build a filesystem-safe base name: 2026-07-07T14-32-05-123_claude-code */
function baseName(target: ProxyTarget): string {
  const iso = new Date().toISOString(); // 2026-07-07T14:32:05.123Z
  const stamp = iso.replace(/:/g, "-").replace(".", "-").replace("Z", "");
  return `${stamp}_${target.agent}`;
}

/**
 * Where a target's traffic actually goes: a scheme, a host and a port.
 *
 * A catalogue ResolvedTarget is always HTTPS on 443 — every provider in the
 * catalogue is a public HTTPS API, so this has never needed to vary, and
 * still does not: it is read straight off upstreamHost, unchanged. A
 * CustomTarget can be anything the student typed, including plain HTTP on an
 * arbitrary port (a local Ollama server, say), so its scheme and port are
 * parsed from the base URL instead of assumed.
 */
export function upstreamConnection(target: ProxyTarget): {
  hostname: string;
  port: number;
  useHttps: boolean;
} {
  if (target.kind === "target") {
    return { hostname: target.upstreamHost, port: 443, useHttps: true };
  }
  const url = new URL(target.upstreamBaseUrl);
  const useHttps = url.protocol === "https:";
  return {
    hostname: url.hostname,
    port: url.port ? Number(url.port) : useHttps ? 443 : 80,
    useHttps,
  };
}

/**
 * The path prefix a CustomTarget's base URL carries, if any — e.g.
 * "/zen/go" for https://opencode.ai/zen/go. Empty for a bare origin, and
 * always empty for a catalogue ResolvedTarget, which never carries one (see
 * upstreamHost). handle() prepends this to each request's own path so a
 * student-typed base URL with a path segment is not silently dropped —
 * without it, https://opencode.ai/zen/go would forward to
 * https://opencode.ai/v1/chat/completions instead of
 * https://opencode.ai/zen/go/v1/chat/completions, a 404.
 *
 * agents.ts already strips a trailing slash and collapses a bare "/" to ""
 * before this is stored, so plain concatenation against a leading-slash
 * request path never produces a doubled or missing slash — but the
 * stripping is repeated here too, since nothing stops a test or a future
 * caller from constructing a CustomTarget by hand with a trailing slash.
 */
export function upstreamPathPrefix(target: ProxyTarget): string {
  if (target.kind === "target") return "";
  const { pathname } = new URL(target.upstreamBaseUrl);
  return pathname === "/" ? "" : pathname.replace(/\/+$/, "");
}

/**
 * Headers forwarded upstream. We strip hop-by-hop headers, and we ask for an
 * uncompressed response so the capture is readable, then recompute the length
 * against the buffered body.
 *
 * We deliberately keep `content-encoding`. Some agents compress the request
 * body, and the upstream must receive those bytes exactly as the agent produced
 * them. Only the copy we write to disk is decoded.
 *
 * Auth headers pass through untouched so the real request still authenticates.
 */
function forwardHeaders(
  headers: http.IncomingHttpHeaders,
  body: Buffer
): http.OutgoingHttpHeaders {
  const out: http.OutgoingHttpHeaders = { ...headers };
  delete out["host"];
  delete out["connection"];
  delete out["accept-encoding"]; // force identity so we can read the stream
  delete out["transfer-encoding"];
  delete out["content-length"];
  if (body.length > 0) out["content-length"] = String(body.length);
  return out;
}

export function handle(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  target: ProxyTarget
): void {
  const reqPath = req.url ?? "/";
  // The path actually sent upstream: the agent's own request path, prefixed
  // with whatever path segment the student's custom base URL carried (e.g.
  // "/zen/go" + "/v1/chat/completions"). Empty prefix, catalogue target or
  // path-free custom target alike, leaves reqPath untouched — see
  // upstreamPathPrefix.
  const upstreamPath = upstreamPathPrefix(target) + reqPath;

  const bodyChunks: Buffer[] = [];
  req.on("data", (chunk: Buffer) => bodyChunks.push(chunk));
  req.on("end", () => {
    const body = Buffer.concat(bodyChunks);
    const timestamp = new Date().toISOString();
    const base = baseName(target);
    const encoding = req.headers["content-encoding"];
    const { hostname, port, useHttps } = upstreamConnection(target);

    const onUpstreamResponse = (upstreamRes: http.IncomingMessage) => {
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
      const responseChunks: Buffer[] = [];
      upstreamRes.on("data", (chunk: Buffer) => {
        responseChunks.push(chunk);
        res.write(chunk); // stream straight back to the agent, unbuffered
      });
      upstreamRes.on("end", () => {
        res.end();
        const responseRaw = Buffer.concat(responseChunks).toString("utf8");
        writeCapture({
          base,
          target,
          timestamp,
          method: req.method ?? "POST",
          path: reqPath,
          statusCode: upstreamRes.statusCode ?? 0,
          headers: req.headers,
          requestBody: body,
          requestEncoding: Array.isArray(encoding) ? encoding[0] : encoding,
          responseRaw,
        });
      });
    };

    const requestOptions: http.RequestOptions = {
      hostname,
      port,
      path: upstreamPath,
      method: req.method,
      headers: {
        ...forwardHeaders(req.headers, body),
        host: hostname,
      },
    };
    const upstreamReq = useHttps
      ? https.request(requestOptions, onUpstreamResponse)
      : http.request(requestOptions, onUpstreamResponse);

    upstreamReq.on("error", (err) => {
      console.error(`[request-logger] upstream error: ${err.message}`);
      if (!res.headersSent) {
        res.writeHead(502, { "content-type": "application/json" });
      }
      res.end(
        JSON.stringify({
          error: `request-logger upstream error: ${err.message}`,
        })
      );
    });

    if (body.length > 0) upstreamReq.write(body);
    upstreamReq.end();
  });
}

/**
 * Some agents probe the upstream with a WebSocket upgrade before falling
 * back to plain HTTP — Codex on a ChatGPT subscription does this against
 * /backend-api/codex/responses. This proxy is HTTP-only end to end, and
 * letting the attempt through does not fail closed, it stalls forever: a
 * successful upstream upgrade arrives on the outbound request's 'upgrade'
 * event, not 'response', and nothing here listens for it, so Node just
 * closes that socket with no response and no error. Nothing ever calls
 * res.end() on the agent's connection, so the agent is left waiting on a
 * reply that will never come.
 *
 * Answering every upgrade attempt with 426 here, immediately, gives the
 * agent's own fallback logic something concrete to react to instead of
 * silence, so it retries over plain HTTP right away rather than hanging or
 * waiting out its own timeout.
 */
export function rejectUpgrade(req: http.IncomingMessage, socket: Duplex): void {
  console.log(
    dim(
      `[request-logger] ${req.method ?? "GET"} ${req.url ?? "/"} tried a WebSocket upgrade -> 426 (forcing HTTP fallback)`
    )
  );
  socket.end(
    "HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"
  );
}
