#!/usr/bin/env bash
# Tests for scripts/ci/refresh-gate.sh.
#
#   scripts/ci/tests/test_refresh_gate.sh
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
gate=${GATE:-"$here/../refresh-gate.sh"}
failures=0

# check NAME EXPECTED VAR=VALUE...
#   EXPECTED is "run save_day save_state", e.g. "true true false".
check() {
  local name=$1 expected=$2 out got
  shift 2
  out=$(env -i PATH="$PATH" "$@" bash "$gate")
  got="$(sed -n 's/^run=//p' <<<"$out") $(sed -n 's/^save_day=//p' <<<"$out") $(sed -n 's/^save_state=//p' <<<"$out")"
  if [ "$got" = "$expected" ]; then
    echo "ok   $name"
  else
    echo "FAIL $name: expected '$expected', got '$got'"
    printf '     %s\n' "${out//$'\n'/$'\n'     }"
    failures=$((failures + 1))
  fi
}

m=0123456789abcdef0123456789abcdef

check "dispatch always runs and records nothing" "true false false" \
  EVENT=workflow_dispatch PROBE_STATUS=ok MARKER=$m DAY_DONE=true STATE_DONE=true
check "first run of the day runs and records the day and the state" "true true true" \
  EVENT=schedule PROBE_STATUS=ok MARKER=$m DAY_DONE=false STATE_DONE=false
check "first run of the day runs even when Cricsheet is unreachable" "true true false" \
  EVENT=schedule PROBE_STATUS=unreachable DAY_DONE=false
check "first run of the day runs without a marker" "true true false" \
  EVENT=schedule PROBE_STATUS=no-validators DAY_DONE=false
check "later hour, unreachable: skip" "false false false" \
  EVENT=schedule PROBE_STATUS=unreachable DAY_DONE=true
check "later hour, blocked by robots.txt: skip" "false false false" \
  EVENT=schedule PROBE_STATUS=blocked DAY_DONE=true
check "later hour, no probe answer at all: skip" "false false false" \
  EVENT=schedule DAY_DONE=true
check "later hour, no ETag or date: skip (daily only)" "false false false" \
  EVENT=schedule PROBE_STATUS=no-validators DAY_DONE=true
check "later hour, same archives as an earlier run today: skip" "false false false" \
  EVENT=schedule PROBE_STATUS=ok MARKER=$m DAY_DONE=true STATE_DONE=true
check "later hour, archives changed: run and record the state" "true false true" \
  EVENT=schedule PROBE_STATUS=ok MARKER=$m DAY_DONE=true STATE_DONE=false

# The summary line and $GITHUB_OUTPUT are written inside Actions.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
env -i PATH="$PATH" EVENT=schedule PROBE_STATUS=ok MARKER=$m DAY_DONE=true STATE_DONE=true \
  GITHUB_OUTPUT="$tmp/out" GITHUB_STEP_SUMMARY="$tmp/summary" bash "$gate" >/dev/null
if grep -qx "run=false" "$tmp/out" && grep -q "^\*\*Skipped this hour.\*\* Nothing new on Cricsheet" "$tmp/summary"; then
  echo "ok   writes \$GITHUB_OUTPUT and the summary"
else
  echo "FAIL writes \$GITHUB_OUTPUT and the summary"
  cat "$tmp/out" "$tmp/summary" | sed 's/^/     /'
  failures=$((failures + 1))
fi

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all refresh-gate tests passed"
