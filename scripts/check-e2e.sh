#!/usr/bin/env bash
# The window's end-to-end tests, in Docker (ADR 0058; the maintainer's
# decision of 2026-11-02, fix release 0.8.5 item C2): never on a Mac's own
# window server, which aborted under Playwright three times (ADR 0069 item
# 8), and with several workers, which a Mac could not afford. On a Mac
# they took 1 h 10 with one worker.
#
# Two suites, both in Playwright's own image (the version of
# app/ui/package.json), in one container:
#
# - the browser harness (app/ui/playwright.config.mjs), every project of
#   the config — WebKit, Chromium and the phone and tablet sizes — in two
#   phases, one after the other:
#   1. everything but the 3D specs, with E2E_WORKERS workers (default 3);
#   2. the 3D specs alone, one worker: every test of a `dice3d*.spec.mjs`
#      file and those tagged `@gl` elsewhere (a fall of the 3D dice in a
#      table or the oracle), on the same projects as before. They draw in
#      WebGL on the image's CPU renderers (SwiftShader, llvmpipe), seconds
#      of every core a throw: in the parallel run they starved the tests
#      beside them and were starved by them (the 3D dice among the timing
#      failures of 2026-11-03 below; a board's pan read back short under
#      the battery of 2026-11-22). 95 tests, 529 s alone on 2026-11-22
#      (their times summed to 685 s inside the parallel run). With them,
#      the tests tagged `@alone`: they read frames or timing against the
#      clock (a fade's middle, a drag's steps, a word told in time), and
#      under three workers the browser skipped the frames they read (four
#      such failures on 2026-11-23, each green 16 of 16 or more alone).
#   The phase is E2E_PHASE, read by the config (unset, as `npm run e2e`
#   on a Mac, everything runs); a phase the arguments leave empty is
#   skipped, and arguments that select nothing in either fail;
# - the server's (app/ui/playwright.server.config.mjs): the window against
#   a real `verso serve`, one worker as its config says (one server, one
#   database). Its `verso` is a Linux build of verso-cli, made first in the
#   verso-ci image (scripts/ci/Dockerfile) into the volume scripts/check-linux.sh
#   builds in, mounted read-only into the Playwright container.
#
# One after the other, not at once: run together on 2026-11-03 (a 4-CPU
# Docker machine) the two suites took 48 min and starved each other's
# browsers — 14 timing failures (the 3D dice in Chromium's software WebGL,
# a board's pan and zoom, a session's end), every one green when run again
# alone. The harness's own fault on any console error or log line is kept:
# the specs and fixtures are the repository's, unchanged.
#
# The repository goes in read-only and is copied inside (no target/, .git,
# node_modules or earlier results), so nothing here touches the checkout but
# the results: on a failure, Playwright's traces and screenshots are copied
# back to app/ui/e2e/results and app/ui/e2e-server/results.
#
# `--ui` runs the harness's suite alone, `--server` the server's; any other
# argument goes to both `playwright test` runs (a file, `-g`, `--project`).
# Needs Docker; the npm cache and the Rust build live in named volumes, so a
# second run starts in about a minute.
set -euo pipefail
cd "$(dirname "$0")/.."
printf 'checking %s\n' "$(git rev-parse --short HEAD 2>/dev/null || echo 'no git')"
command -v docker >/dev/null || { echo "docker not found"; exit 1; }

ui=1 server=1
case "${1:-}" in
  --ui) server=0; shift ;;
  --server) ui=0; shift ;;
esac
workers="${E2E_WORKERS:-3}"
pw="$(node -p 'require("./app/ui/package.json").devDependencies["@playwright/test"]')"
image="mcr.microsoft.com/playwright:v${pw}-noble"

if [ "$server" = 1 ]; then
  printf '\n== verso-cli for the server suite, in the verso-ci image\n'
  # The build volumes and settings of scripts/check-linux.sh, so each of the
  # two reuses what the other built.
  ci="$(bash scripts/ci/image.sh)"
  docker run --rm \
    -v "$PWD":/src:ro -w /src \
    -v verso-linux-target:/target \
    -e CARGO_PROFILE_DEV_DEBUG=0 -e CARGO_PROFILE_TEST_DEBUG=0 \
    -v verso-cargo-registry:/usr/local/cargo/registry \
    "$ci" cargo build -q --locked -p verso-cli
fi

# Only this run's results come back.
rm -rf app/ui/e2e/results app/ui/e2e-server/results
mkdir -p app/ui/e2e/results app/ui/e2e-server/results
printf '\n== the end-to-end tests in %s (harness: %s workers)\n' "$image" "$workers"
# --init reaps the browsers' children; --ipc=host as Playwright's docs ask
# for Chromium, which otherwise runs out of shared memory.
docker run --rm --init --ipc=host \
  -v "$PWD":/src:ro \
  -v verso-e2e-npm:/root/.npm \
  -v verso-linux-target:/verso-target:ro \
  -v "$PWD/app/ui/e2e/results":/out/e2e \
  -v "$PWD/app/ui/e2e-server/results":/out/e2e-server \
  -e UI="$ui" -e SERVER="$server" -e WORKERS="$workers" \
  -e OWNER="$(id -u):$(id -g)" \
  "$image" bash -c '
set -uo pipefail
mkdir /work && cd /src
tar --exclude=./target --exclude=./.git --exclude=./.claude --exclude="*/node_modules" \
  --exclude=./app/ui/e2e/.site --exclude=./app/ui/e2e/results \
  --exclude=./app/ui/e2e-server/results --exclude=./docs/media -cf - . | tar -xf - -C /work
cd /work/app/ui
npm ci --no-audit --no-fund --loglevel=error >/dev/null || exit 1
npm run build >/dev/null 2>&1 || { npm run build; exit 1; }
rc=0
if [ "$UI" = 1 ]; then
  # How many tests a phase has with these arguments (0: the phase is skipped).
  count() { E2E_PHASE="$1" npx playwright test --list "${@:2}" 2>/dev/null | awk "/^Total: /{n=\$2} END{print n+0}"; }
  many=$(count parallel "$@") gl=$(count gl "$@")
  if [ "$many" = 0 ] && [ "$gl" = 0 ]; then
    printf "\nthe harness suite: no test matches %s\n" "$*"
    rc=1
  fi
  start=$(date +%s)
  if [ "$many" != 0 ]; then
    printf "\n== the harness suite without the 3D specs, %s workers\n" "$WORKERS"
    E2E_PHASE=parallel npx playwright test --workers="$WORKERS" "$@" || { rc=1; cp -R e2e/results/. /out/e2e/; }
  fi
  mid=$(date +%s)
  if [ "$gl" != 0 ]; then
    # Playwright empties e2e/results first: phase 1 failures were copied out above.
    printf "\n== the 3D specs alone, 1 worker\n"
    E2E_PHASE=gl npx playwright test --workers=1 "$@" || { rc=1; cp -R e2e/results/. /out/e2e/; }
  fi
  printf "\nthe harness suite: %s s (without the 3D specs %s s, the 3D specs %s s)\n" \
    "$(( $(date +%s) - start ))" "$(( mid - start ))" "$(( $(date +%s) - mid ))"
fi
if [ "$SERVER" = 1 ]; then
  start=$(date +%s)
  printf "\n== the server suite\n"
  CARGO_TARGET_DIR=/verso-target npx playwright test -c playwright.server.config.mjs "$@" \
    || { rc=1; cp -R e2e-server/results/. /out/e2e-server/; }
  printf "\nthe server suite: %s s\n" "$(( $(date +%s) - start ))"
fi
chown -R "$OWNER" /out
exit $rc
' e2e "$@"
