## Verification checks

Do these checks in this order before you report a change to `app/` as complete:

1. `npm run typecheck`
2. `npm run lint:oxlint`
3. `npm run lint:boundaries`
4. `npm run test`
5. `npm run test:mutation`

`app/modules/` holds deep modules: see [app/modules/README.md](./app/modules/README.md) before adding or importing one.

### About agent-browser

agent-browser lets you drive a real browser through the app from the
terminal: open a page, click, and read the DOM back. Use it to check a change
that `typecheck` and `test` cannot see, and to answer a question about the
page yourself rather than asking the person you are working for. See
`docs/agents/agent-browser.md`.

## When something breaks

| Symptom                                                                                                                     | Cause                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 401 "Select a user from the DevUI panel"                                                                                    | No user in the session — switch users and country in the floating panel (`app/components/dev-ui.tsx`).                                                                                                                               |
| `tsc` reports every `./+types/*` import missing                                                                             | Typegen has not run. Use `npm run typecheck`, which runs `react-router typegen` first.                                                                                                                                               |
| After `npm run db:seed`, a Notification never arrives, or a SuprSend Staging feed shows old items                           | Expected. Ids repeat after a reseed, so idempotency keys repeat: SuprSend drops a trigger whose key it saw in the last 24 hours, and Staging feeds keep items from earlier seeds.                                                    |
| A web push never arrives (SuprSend's log: "Computing channels to notify on: Inbox"), or arrives for the previous DevUI user | The DevUI switch moves this browser's push between users, and can leave it attached to the previous one; logout detaches it correctly. Test push with the recipient signed in on their own window and the actor in a private window. |
| `npm run reset` waits at a menu, or `main` is N ahead / M behind `origin/main` after one                                    | `reset` moves the current branch to a lesson checkpoint. To add a lesson to your own work, use `npm run cherry-pick <slug>`: it asks nothing and keeps your commits.                                                                 |

## Agent skills

### Issue tracker

Issues and PRDs live as GitHub issues on your own copy of this repo (the `origin` remote), never on `ai-hero-dev/cohort-005-project`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.
