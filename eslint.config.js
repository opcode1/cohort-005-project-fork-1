import { fileURLToPath } from "node:url";

import { includeIgnoreFile } from "@eslint/compat";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

const gitignore = fileURLToPath(new URL(".gitignore", import.meta.url));

export default defineConfig(
  includeIgnoreFile(gitignore),
  {
    ignores: [
      "drizzle/meta/",
      ".agents/skills/",
      // SuprSend's service worker, copied verbatim.
      "app/lib/suprsend-serviceworker.js",
    ],
  },
  {
    files: ["**/*.{ts,tsx,js,jsx,mjs,cjs}"],
    languageOptions: {
      parser: tseslint.parser,
      ecmaVersion: "latest",
      sourceType: "module",
    },
    plugins: {
      "react-hooks": reactHooks,
    },
    // Rules arrive in step 2 of the lint plan.
    rules: {},
  }
);
