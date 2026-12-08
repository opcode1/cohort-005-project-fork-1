import { ESLint } from "eslint";

import { listStagedFiles, readStagedFile } from "./staged-files";

const eslint = new ESLint();
const results: ESLint.LintResult[] = [];

for (const path of listStagedFiles()) {
  if (!/\.[cm]?[jt]sx?$/.test(path)) continue;
  if (await eslint.isPathIgnored(path)) continue;

  const source = readStagedFile(path).toString("utf8");
  results.push(...(await eslint.lintText(source, { filePath: path })));
}

const problems = results.filter((result) => result.messages.length > 0);
if (problems.length > 0) {
  const formatter = await eslint.loadFormatter("stylish");
  console.error(await formatter.format(problems));
}

const errorCount = results.reduce((sum, result) => sum + result.errorCount, 0);
if (errorCount > 0) {
  console.error(
    "ESLint: fix the errors above, stage the result, and commit again.\n"
  );
  process.exitCode = 1;
}
