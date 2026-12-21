// A re-export outside a module's entry point is a Middle Man: it keeps an old
// import path alive and hides where the code lives. PR #49 moved
// MAX_NOTE_LENGTH into a module and left `export { MAX_NOTE_LENGTH }` behind
// in app/lib so its importers would not have to change. Point the importers
// at the source instead.
//
// A module's entry points (the files at the root of app/modules/<name>/) are
// re-exports by design, so the rule skips them. See app/modules/README.md.

const ENTRY_POINT = /[\\/]app[\\/]modules[\\/][^\\/]+[\\/][^\\/]+$/;

function findVariable(scope, name) {
  for (let s = scope; s; s = s.upper) {
    const variable = s.set.get(name);
    if (variable) return variable;
  }
  return null;
}

function isImported(scope, name) {
  return Boolean(
    findVariable(scope, name)?.defs.some((d) => d.type === "ImportBinding")
  );
}

const noReExport = {
  meta: {
    type: "suggestion",
    docs: {
      description: "Allow re-exports only in a module's entry points",
    },
    messages: {
      reExport:
        "Re-export outside a module's entry point. Make the importers import from where the code is defined, and delete this line.",
    },
    schema: [],
  },
  create(context) {
    if (ENTRY_POINT.test(context.filename)) return {};
    return {
      ExportAllDeclaration(node) {
        context.report({ node, messageId: "reExport" });
      },
      ExportNamedDeclaration(node) {
        if (node.source) {
          context.report({ node, messageId: "reExport" });
          return;
        }
        if (node.declaration) return;
        const scope = context.sourceCode.getScope(node);
        for (const specifier of node.specifiers) {
          if (isImported(scope, specifier.local.name)) {
            context.report({ node: specifier, messageId: "reExport" });
          }
        }
      },
    };
  },
};

// An Oxlint JS plugin: .oxlintrc.json loads it, and the rule runs as
// `exports/no-re-export`.
export default {
  meta: { name: "exports" },
  rules: { "no-re-export": noReExport },
};
