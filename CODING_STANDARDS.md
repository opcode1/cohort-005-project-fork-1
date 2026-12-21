# Coding standards

## Check permission in the action, not only the loader

A loader guard does not protect an action. They are separate requests, so the
action makes its own check: who is signed in, and whether they may do this to
this record. For a week anybody who was signed in could approve a refund by
posting to `/admin/refunds`.

## Keep secrets on the server

Anything the browser can read is public. A secret is read only in a `.server`
file, and never returned from a loader.

## Parse untrusted input with a schema, at the edge

Form data, search parameters and request bodies go through a zod schema before
any value reaches a query. `formData.get("x") as string` and
`String(formData.get("x"))` both skip it: the cast is a lie the type checker
believes. `Number("")` is `0`, and an empty `lessonId` once opened lesson 0 for
every learner. Parse once, at the boundary; after that the value has a type,
so trust it.

## Return what the user can fix, throw everything else

An action returns validation errors the user can correct in the form:

```ts
return data({ errors: parsed.errors }, { status: 400 });
```

Anything else that stops a loader or action (not found, not allowed) is
thrown, so the route keeps one success path:

```ts
if (!lesson) throw data("Lesson not found", { status: 404 });
```

## Wrap related writes in a transaction

Two writes that must both land, or neither, go in a transaction. If the second
one fails and the first stayed, you have invented a state nothing knows how to
read. The refund was approved, the enrollment was never ended, and the learner
kept the course.

## Soft-delete anything a person can point at

If another row references it, or a person has a link to it, mark it deleted
and filter it out on read. Deleting a lesson used to take the learners' notes
and bookmarks with it.

## Bound every query

One query per item is N+1 queries: use a join, or one query with an `IN`. The
notes loader ran one query per lesson, forty lessons per course. A query whose
row count grows with the age of the product takes a limit; it is fine on a
seeded database and fatal on a real one. The instructor's students page timed
out on the first big course.

## Enumerations live in the schema file

A status string that the code compares against is an enum in
`app/db/schema.ts`, not a literal repeated across files. Refund status was
`"pending"` in four files and `"Pending"` in one.

## Inject the clock

A function that calls `Date.now()` cannot be tested at a fixed moment. Take
the time as an argument. The refund window tests failed every night at
midnight until we did this.

When a helper you need reads the clock itself, give it a required `now`
parameter and pass the time in from its callers. A second copy that takes
`now` leaves two formatters to drift apart: a note card once copied
`formatRelativeTime` line for line, beside a discussion that kept the
original.

## Fill a form field from loader data with `defaultValue`

A field that shows saved data is uncontrolled: `defaultValue`, with a `key`
that changes when the saved value does (`key={note?.updatedAt}`), so new
data replaces it. `useState(note.body)` reads the data once, on mount, and
keeps its stale copy when the loader revalidates. A note box built that way
showed the old text after a save from another tab, marked as unsaved
changes.

## A comment explains why

Name and extract until a comment is unnecessary. A comment earns its place
only for a _why_ the code cannot express: a constraint, a decision, a link to
the ADR behind it. A comment that restates _what_ the code does goes stale the
first time the code changes.
