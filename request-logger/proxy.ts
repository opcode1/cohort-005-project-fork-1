/**
 * request-logger — see every request your coding agent sends to the model.
 *
 * It sits between a coding agent and the model provider's API. It forwards
 * every request untouched — auth header and all — streams the response straight
 * back so the agent is unaffected, and writes a readable Markdown document for
 * each request showing exactly what was sent to the model.
 *
 * On the first run it asks which agent you use. It saves the answer, prints the
 * exact command for that agent, and forwards to that agent's one upstream host.
 * Run it with --force to choose again.
 *
 * Run:   npm run request-logger
 *        npm run request-logger -- --force
 *
 * Zero runtime dependencies — Node built-ins only.
 */

import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveChoice, type AgentChoice } from "./agents";
import { askChoice, clearChoice, loadChoice, saveChoice } from "./config";
import { bold, dim, printBanner, wrap } from "./proxy-banner";
import { PORT, STATE_FILE } from "./proxy-settings";
import { handle, rejectUpgrade } from "./proxy-upstream";

/**
 * Ask the wizard, and keep the answer only if it is to be kept.
 *
 * `offerToRemember` is false when the student has already answered that
 * question: --force replaces a preference they chose to keep, so the new answer
 * simply takes its place. An agent that cannot be logged is never saved.
 */
async function ask(offerToRemember: boolean): Promise<AgentChoice> {
  const { choice, remember } = await askChoice({ offerToRemember });
  if (remember) saveChoice(STATE_FILE, choice);
  return choice;
}

async function main(): Promise<void> {
  const force = process.argv.includes("--force");

  // --force forgets the old answer before it asks. The new answer then replaces
  // it, and a choice that is never saved, such as an agent that cannot be
  // logged, leaves nothing stale behind.
  if (force) clearChoice(STATE_FILE);

  let choice = force ? null : loadChoice(STATE_FILE);
  if (!choice) choice = await ask(!force);

  let resolution = resolveChoice(choice, {
    port: PORT,
    platform: process.platform,
  });

  // A saved choice the catalogue no longer understands is not the student's
  // fault. Ask again rather than making them find the flag.
  if (resolution.kind === "error") {
    console.log("");
    console.log(`[request-logger] ${resolution.message}`);
    // A saved file exists, so the student already asked to be remembered.
    choice = await ask(false);
    resolution = resolveChoice(choice, {
      port: PORT,
      platform: process.platform,
    });
  }

  if (resolution.kind === "error") {
    console.error(`[request-logger] ${resolution.message}`);
    process.exit(1);
  }

  if (resolution.kind === "request") {
    const rule = dim("-".repeat(72));
    const what = resolution.agentLabel
      ? `${resolution.agentLabel} in that setup is`
      : "Your agent is";
    console.log("");
    console.log(rule);
    console.log(`  ${bold(`${what} not in this list yet.`)}`);
    console.log(rule);
    console.log("");
    for (const line of wrap(
      "This list holds the setups that have been tested. Yours can be added. " +
        "Each one needs three facts: the host your agent talks to, the wire " +
        "format it uses, and the command that points it at this tool.",
      68
    )) {
      console.log(`  ${line}`);
    }
    console.log("");
    console.log("  Ask for it here, and say which agent you use:");
    console.log("");
    console.log(`      ${bold(resolution.url)}`);
    console.log("");
    return;
  }

  if (resolution.kind === "refusal") {
    const rule = dim("-".repeat(72));
    console.log("");
    console.log(rule);
    console.log(
      `  ${bold(resolution.agentLabel)} cannot be logged by this tool.`
    );
    console.log(rule);
    console.log("");
    for (const line of wrap(resolution.reason, 68)) console.log(`  ${line}`);
    console.log("");
    console.log(
      dim("  This is worth knowing on its own: some tools send the system")
    );
    console.log(
      dim("  prompt from your machine, and some build it on their servers.")
    );
    console.log(dim("  Only the first kind can ever be inspected."));
    console.log("");
    console.log(
      "  To follow the lesson, install one of the other agents, then run:"
    );
    console.log("");
    console.log(`      ${bold("npm run request-logger")}`);
    console.log("");
    return;
  }

  const target = resolution;
  const server = http.createServer((req, res) => handle(req, res, target));
  server.on("upgrade", rejectUpgrade);
  server.listen(PORT, () => {
    printBanner(target);
  });
}

// Only start the wizard and the server when this file is run directly (`npm
// run request-logger`, or `tsx request-logger/proxy.ts`), so importing it
// never starts the interactive wizard.
const isMain =
  path.resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(`[request-logger] ${(err as Error).message}`);
    process.exit(1);
  });
}
