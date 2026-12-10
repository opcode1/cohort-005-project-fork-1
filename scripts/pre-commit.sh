#!/bin/sh
# Runs every pre-commit check in parallel. The budget is three seconds, so
# typecheck and boundaries use caches in node_modules/.cache. Tests stay in the
# pre-push hook and `npm run check`: even the tests related to one file take
# 5-10s.
# lint-staged runs with --no-stash: its checks never write, and stashing would
# change the working tree under the checks running beside it.

logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT

run() {
  name=$1
  shift
  ("$@" >"$logs/$name.log" 2>&1 || touch "$logs/$name.failed") &
}

# Generated route types import each route module, so edits inside a route
# need no typegen. Only a change to the route table (app/routes.ts) does.
typecheck() {
  if [ ! -d .react-router/types ] ||
    git diff --cached --name-only | grep -qx "app/routes.ts"; then
    node_modules/.bin/react-router typegen || return 1
  fi
  node node_modules/typescript-7/bin/tsc --incremental \
    --tsBuildInfoFile node_modules/.cache/tsbuildinfo
}

# Boundaries depend only on imports, so skip unless the staged diff adds or
# removes one, and then cruise only the staged files: a new violation has to
# start in one of them. `npm run lint:boundaries` still cruises all of app/.
boundaries() {
  git diff --cached -U0 -- app | grep -E '^[+-]' | grep -vE '^(\+\+\+|---) ' |
    grep -qE "\bimport\b|\bfrom +[\"']|\brequire\(" || return 0
  files=$(git diff --cached --name-only --diff-filter=ACMR -- \
    'app/*.ts' 'app/*.tsx')
  [ -n "$files" ] || return 0
  node_modules/.bin/depcruise $files
}

run lint-staged node_modules/.bin/lint-staged --no-stash --no-hide-partially-staged
run typecheck typecheck
run boundaries boundaries
wait

status=0
for failed in "$logs"/*.failed; do
  [ -e "$failed" ] || continue
  name=$(basename "$failed" .failed)
  echo "✖ $name failed:"
  cat "$logs/$name.log"
  echo
  status=1
done
exit $status
