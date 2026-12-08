import { listStagedFiles, readStagedFile } from "./staged-files";
import { findOverBudget, formatReport } from "./token-budget";

const staged = listStagedFiles().map((path) => ({
  path,
  content: readStagedFile(path),
}));
const overBudget = findOverBudget(staged);

if (overBudget.length > 0) {
  console.error(formatReport(overBudget));
  process.exitCode = 1;
}
