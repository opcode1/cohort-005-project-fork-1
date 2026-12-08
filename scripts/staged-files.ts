import { execFileSync } from "node:child_process";

// The pre-commit checks read the staged version of each file, not the working
// copy, so a partly staged file is judged on what is actually being committed.

export function listStagedFiles(): string[] {
  const output = execFileSync(
    "git",
    ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"],
    { encoding: "utf8" }
  );
  return output.split("\0").filter(Boolean);
}

export function readStagedFile(path: string): Buffer {
  return execFileSync("git", ["show", `:${path}`], {
    maxBuffer: 256 * 1024 * 1024,
  });
}
