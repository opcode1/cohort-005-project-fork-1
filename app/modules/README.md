# Modules

Each folder here is a **deep module**: a lot of behaviour behind a small
interface. Copy `example/` to start a new one.

```
app/modules/
  <name>/
    index.ts          ← an entry point (public). Import this from outside.
    index.server.ts   ← another entry point; a module may expose several.
    lib/              ← implementation: private, free to import each other.
    tests/            ← tests and fixtures: private, test through entry points.
```

**Import only through a module's entry points**, the files at its root.
Anything in a subfolder is private, whatever the folder is called.

**No barrel files.** Don't re-export a whole subtree through one `index.ts`.
Expose several small entry points instead (`index.ts`, `client.ts`,
`index.server.ts`), each with only what its callers need.

Check the rules with `npm run lint:boundaries`. All four are errors:

1. **Entry-point boundary.** Code outside a module (routes, `app/lib`, other
   modules) imports only its root files, never anything in its subfolders.
2. **Intra-module freedom.** A module's own files import each other freely.
3. **Tests through the entry points.** Files in `<name>/tests/` import entry
   points (any module's) and their own `tests/` fixtures, never any module's
   subfolder internals, not even their own.
4. **No cycles.** No dependency cycles anywhere in `app/`.

Modules are flat: one level of folders here. A module's internals may nest as
deep as they like, but a module never contains another module.
