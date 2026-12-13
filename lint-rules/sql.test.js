import { RuleTester } from "oxlint/plugins-dev";
import plugin from "./sql.js";

const rule = plugin.rules["no-dynamic-raw"];

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: "latest", sourceType: "module" },
});

const errors = [{ messageId: "dynamic" }];

ruleTester.run("sql/no-dynamic-raw", rule, {
  valid: [
    `import { sql } from "drizzle-orm"; sql.raw("DESC");`,
    `import { sql } from "drizzle-orm"; sql.raw(\`created_at DESC\`);`,
    `import { sql } from "drizzle-orm"; sql\`title LIKE \${term}\`;`,
    `import { sql as s } from "drizzle-orm"; s.raw("count(*)");`,
    `import { sql } from "drizzle-orm/sqlite-core"; sql.raw("1");`,
    // Only Drizzle's sql is in scope.
    `const sql = { raw: (x) => x }; sql.raw(userInput);`,
    `import { sql } from "some-other-lib"; sql.raw(userInput);`,
    `String.raw\`\${x}\`;`,
  ],
  invalid: [
    {
      // The courses search from the `search-built-with-sql-raw` lesson.
      code: `import { sql } from "drizzle-orm";
        sql.raw(\`(title LIKE '%\${search}%' OR description LIKE '%\${search}%')\`);`,
      errors,
    },
    {
      code: `import { sql } from "drizzle-orm"; sql.raw(column);`,
      errors,
    },
    {
      code: `import { sql } from "drizzle-orm"; sql.raw("a = '" + value + "'");`,
      errors,
    },
    {
      code: `import { sql } from "drizzle-orm"; sql.raw(build());`,
      errors,
    },
    {
      code: `import { sql } from "drizzle-orm"; sql.raw(cond ? "ASC" : "DESC");`,
      errors,
    },
    {
      code: `import { sql as s } from "drizzle-orm"; s.raw(\`\${x}\`);`,
      errors,
    },
    {
      code: `import * as d from "drizzle-orm"; d.sql.raw(x);`,
      errors,
    },
    {
      code: `import { sql } from "drizzle-orm"; sql["raw"](x);`,
      errors,
    },
    {
      code: `import { sql } from "drizzle-orm";
        function f(q) { return sql.raw(q); }`,
      errors,
    },
  ],
});
