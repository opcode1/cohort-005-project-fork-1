export const TOKEN_BUDGET = 5000;

// A cheap estimate: English text and code average about four bytes per token.
const BYTES_PER_TOKEN = 4;

const EXEMPT_PATHS = [
  /(^|\/)package-lock\.json$/,
  /^drizzle\/meta\//,
  /^drizzle\/[^/]+\.sql$/,
  /^\.agents\/skills\//,
];

export type StagedFile = { path: string; content: Buffer };
export type OverBudgetFile = { path: string; tokens: number };

export function estimateTokens(byteLength: number): number {
  return Math.ceil(byteLength / BYTES_PER_TOKEN);
}

function isExempt(path: string): boolean {
  return EXEMPT_PATHS.some((pattern) => pattern.test(path));
}

// Git's own test: a NUL byte in the first 8,000 bytes means binary.
function isBinary(content: Buffer): boolean {
  return content.subarray(0, 8000).includes(0);
}

export function findOverBudget(files: StagedFile[]): OverBudgetFile[] {
  return files
    .filter((file) => !isExempt(file.path) && !isBinary(file.content))
    .map((file) => ({
      path: file.path,
      tokens: estimateTokens(file.content.byteLength),
    }))
    .filter((file) => file.tokens > TOKEN_BUDGET);
}

const SPLIT_GUIDANCE = [
  {
    kind: "Route module",
    matches: (path: string) => path.startsWith("app/routes/"),
    advice:
      "keep the loader, action and page component in the route file. Move data access and business rules into `app/lib/<feature>.server.ts`, and each self-contained piece of UI into `app/components/<feature>/`.",
  },
  {
    kind: "Test file",
    matches: (path: string) => /\.test\.[cm]?[jt]sx?$/.test(path),
    advice:
      "split by behaviour into `<name>.<behaviour>.test.ts` files beside the original, one `describe` per file. Move setup they share into a helper module next to them.",
  },
  {
    kind: "Markdown",
    matches: (path: string) => path.endsWith(".md"),
    advice:
      "move each long section into its own file in a folder named after the document, and leave the original as a short index that links to each one.",
  },
  {
    kind: "Code module",
    matches: (path: string) => /\.[cm]?[jt]sx?$/.test(path),
    advice:
      "group the functions by the concept they serve and move each group into its own file. Update every import to the new paths.",
  },
  {
    kind: "Other file",
    matches: () => true,
    advice: "split it by responsibility into files that each fit the budget.",
  },
];

function guidanceFor(path: string): string {
  const guidance = SPLIT_GUIDANCE.find((entry) => entry.matches(path));
  return `${guidance?.kind}: ${guidance?.advice}`;
}

export function formatReport(files: OverBudgetFile[]): string {
  const budget = TOKEN_BUDGET.toLocaleString("en-US");
  const listing = files.map((file) => {
    const pieces = Math.ceil(file.tokens / TOKEN_BUDGET);
    const tokens = file.tokens.toLocaleString("en-US");
    return `  ${file.path}  ~${tokens} tokens, split into at least ${pieces} files`;
  });
  const guidance = [...new Set(files.map((file) => guidanceFor(file.path)))];

  return [
    `Token budget: every file stays under ${budget} tokens (estimated as bytes / ${BYTES_PER_TOKEN}). These staged files are over it:`,
    "",
    ...listing,
    "",
    "Split each one along a seam, so every new file has a single reason to change:",
    "",
    ...guidance.map((line) => `- ${line}`),
    "",
    "A split moves code without changing it: keep behaviour, comments and formatting intact.",
    "Then run `npm run typecheck` and `npm run test`, stage the new files, and commit again.",
    "",
  ].join("\n");
}
