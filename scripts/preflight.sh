#!/bin/sh
# Checks a branch before it is pushed for a pull request, where CI (.github/workflows/ci.yml) runs the rest.
# By default, the quick checks: dependencies, audit, typecheck, boundaries, exports, docs, portability, unit
# tests, build and bundle, then the end-to-end specs changed since main, repeated to catch flaky tests.
# With --full (`npm run preflight:full`), all of CI's Linux checks on this machine, in the same order: the whole
# end-to-end suite, no-network, performance and the packages too (for a release, and for changes to the test
# helpers or the packaging).
# PREFLIGHT_REPEAT sets how often each changed spec runs (default 3); a changed test helper repeats
# the whole suite PREFLIGHT_SUITE_REPEAT times instead (default 1). Linux only; needs xvfb, strace,
# and the dev sandbox profile (`sudo scripts/dev-sandbox-setup.sh`).
set -eu

full=
case "${1-}" in
  --full) full=1 ;;
  '') ;;
  *) echo "usage: preflight.sh [--full]" >&2; exit 2 ;;
esac

cd "$(dirname -- "$0")/.."

step() { printf '\n=== preflight: %s\n' "$1"; }

step 'dependencies match the lockfile'
npm ls --all >/dev/null

step 'audit (fails on high severity)'
npm audit --audit-level=high

step 'typecheck'
npm run typecheck

step 'import boundaries'
npm run boundaries

step 'unneeded exports'
npm run check:exports

step 'docs references'
npm run check:docs
npm run check:guide

step 'dependencies doc'
npm run check:deps

step 'tests portable to macOS and Windows'
npm run check:portable

step 'unit and renderer tests'
npm test

step 'build'
npm run build

step 'bundle check (heavy renderers load lazily)'
npm run check:bundle

if [ -n "$full" ]; then
  step 'end-to-end tests'
  npm run headless -- npm run test:e2e
fi

base=origin/main
changed=$(git diff --name-only --diff-filter=AM "$base"...HEAD -- 'tests/e2e/*.spec.ts' 'tests/helpers/*')
specs=$(printf '%s\n' "$changed" | grep '^tests/e2e/.*\.spec\.ts$' || true)
repeat=${PREFLIGHT_REPEAT:-3}
# A changed helper can affect any spec, so the whole suite is repeated.
if printf '%s\n' "$changed" | grep -q '^tests/helpers/'; then
  specs=tests/e2e
  repeat=${PREFLIGHT_SUITE_REPEAT:-1}
fi
if [ -n "$specs" ]; then
  step "flake check: specs changed since $base, $repeat times each"
  # shellcheck disable=SC2086 # one argument per spec
  npm run headless -- npx playwright test --project=e2e --repeat-each="$repeat" $specs
fi

if [ -z "$full" ]; then
  printf '\n=== preflight: all green (quick; CI runs the rest, or: npm run preflight:full)\n'
  exit 0
fi

step 'no-network harness'
npm run headless -- npm run test:no-network

step 'performance smoke'
GALEO_PERF=1 npm run build
# CI's runner is faster than a busy desktop, where the 50 KB median sits near its limit. An
# over-limit median gets one more run; a second one is reported at the end instead of stopping the
# preflight. Compare its medians with the last ones recorded before pushing.
perf_warning=
npm run headless -- npm run test:perf || {
  step 'performance smoke, again'
  npm run headless -- npm run test:perf || perf_warning=1
}

step 'package'
npm run package

step 'verify the package'
npm run headless -- npm run verify:package

if [ -n "$perf_warning" ]; then
  printf '\n=== preflight: all green except the performance smoke, over its limit twice on this machine\n'
else
  printf '\n=== preflight: all green\n'
fi
