import { RuleTester } from "oxlint/plugins-dev";
import plugin from "./exports.js";

const rule = plugin.rules["no-re-export"];

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: "latest", sourceType: "module" },
});

const lib = "/repo/app/lib/bookmarks-notes.server.ts";
const entry = "/repo/app/modules/note-editor/index.ts";
const errors = [{ messageId: "reExport" }];

ruleTester.run("exports/no-re-export", rule, {
  valid: [
    // Exports of the file's own declarations.
    { code: `export const MAX = 2000;`, filename: lib },
    { code: `const MAX = 2000; export { MAX };`, filename: lib },
    { code: `function f() {} export { f as g };`, filename: lib },
    { code: `type T = string; export type { T };`, filename: lib },
    // Imported, used, not re-exported.
    {
      code: `import { MAX } from "~/modules/note-editor"; export const ok = (s: string) => s.length <= MAX;`,
      filename: lib,
    },
    // A module's entry points re-export by design.
    { code: `export { slugify } from "./lib/impl";`, filename: entry },
    {
      code: `export type { RunCommand } from "./lib/feedback";`,
      filename: entry,
    },
    {
      code: `import { run } from "./lib/run"; export { run };`,
      filename: "/repo/app/modules/feedback/index.server.ts",
    },
  ],
  invalid: [
    {
      // The shim PR #49 left behind.
      code: `import { MAX_NOTE_LENGTH } from "~/modules/note-editor";\nexport { MAX_NOTE_LENGTH };`,
      filename: lib,
      errors,
    },
    {
      code: `export { MAX_NOTE_LENGTH } from "~/modules/note-editor";`,
      filename: lib,
      errors,
    },
    {
      code: `export type { Note } from "~/lib/notes";`,
      filename: "/repo/app/routes/notes.tsx",
      errors,
    },
    {
      code: `export * from "~/lib/notes";`,
      filename: lib,
      errors,
    },
    {
      code: `import { a as b } from "./a"; export { b as c };`,
      filename: lib,
      errors,
    },
    {
      // Only the imported specifier is reported.
      code: `import { a } from "./a"; const own = 1; export { a, own };`,
      filename: lib,
      errors,
    },
    {
      // Deeper than a module's root is the module's private code.
      code: `export { x } from "./impl";`,
      filename: "/repo/app/modules/note-editor/lib/state.ts",
      errors,
    },
  ],
});
