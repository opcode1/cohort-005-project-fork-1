// Drizzle's sql.raw() splices its argument into the query unescaped, so any
// value built at runtime is a SQL injection. This rule allows sql.raw() only
// with a string fixed in the source: a string literal, or a template literal
// with no ${...}. Parameterise values with sql`...${value}` or Drizzle's
// operators (eq, like, inArray) instead.

const DRIZZLE = /^drizzle-orm(\/|$)/;

function isStaticString(node) {
  if (node.type === "Literal") return typeof node.value === "string";
  if (node.type === "TemplateLiteral") return node.expressions.length === 0;
  return false;
}

function propertyName(member) {
  if (!member.computed && member.property.type === "Identifier") {
    return member.property.name;
  }
  if (member.computed && member.property.type === "Literal") {
    return member.property.value;
  }
  return null;
}

function findVariable(scope, name) {
  for (let s = scope; s; s = s.upper) {
    const variable = s.set.get(name);
    if (variable) return variable;
  }
  return null;
}

function importDef(scope, identifier) {
  const variable = findVariable(scope, identifier.name);
  const def = variable?.defs.find((d) => d.type === "ImportBinding");
  if (!def || !DRIZZLE.test(def.parent.source.value)) return null;
  return def.node;
}

// True when `node` is Drizzle's `sql` tag: `sql` imported (under any alias)
// from drizzle-orm, or `ns.sql` for `import * as ns from "drizzle-orm"`.
function isDrizzleSql(scope, node) {
  if (node.type === "Identifier") {
    const spec = importDef(scope, node);
    return (
      spec?.type === "ImportSpecifier" &&
      (spec.imported.name ?? spec.imported.value) === "sql"
    );
  }
  if (node.type === "MemberExpression" && node.object.type === "Identifier") {
    const spec = importDef(scope, node.object);
    return (
      spec?.type === "ImportNamespaceSpecifier" && propertyName(node) === "sql"
    );
  }
  return false;
}

const noDynamicRaw = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Allow Drizzle's sql.raw() only with a string fixed in the source",
    },
    messages: {
      dynamic:
        "sql.raw() inserts its argument into the query unescaped. Pass a fixed string, or put runtime values in sql`...${value}` or a Drizzle operator (eq, like, inArray) so they become bound parameters.",
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee;
        if (callee.type !== "MemberExpression") return;
        if (propertyName(callee) !== "raw") return;
        const scope = context.sourceCode.getScope(node);
        if (!isDrizzleSql(scope, callee.object)) return;

        const [arg] = node.arguments;
        if (!arg || isStaticString(arg)) return;
        context.report({ node: arg, messageId: "dynamic" });
      },
    };
  },
};

// An Oxlint JS plugin: .oxlintrc.json loads it, and the rule runs as
// `sql/no-dynamic-raw`.
export default {
  meta: { name: "sql" },
  rules: { "no-dynamic-raw": noDynamicRaw },
};
