import * as prettier from "prettier";

import { listStagedFiles, readStagedFile } from "./staged-files";

async function isUnformatted(path: string): Promise<boolean> {
  const info = await prettier.getFileInfo(path, {
    ignorePath: ".prettierignore",
  });
  if (info.ignored || !info.inferredParser) return false;

  const options = await prettier.resolveConfig(path);
  const source = readStagedFile(path).toString("utf8");
  return !(await prettier.check(source, { ...options, filepath: path }));
}

const unformatted: string[] = [];
for (const path of listStagedFiles()) {
  if (await isUnformatted(path)) unformatted.push(path);
}

if (unformatted.length > 0) {
  // Single quotes: route files like `instructor.$courseId.tsx` contain `$`.
  const quoted = unformatted.map((path) => `'${path}'`).join(" ");
  console.error(
    [
      "Prettier: these staged files are not formatted:",
      "",
      ...unformatted.map((path) => `  ${path}`),
      "",
      "Format them, stage the result, and commit again:",
      "",
      `  npx prettier --write ${quoted} && git add ${quoted}`,
      "",
    ].join("\n")
  );
  process.exitCode = 1;
}
