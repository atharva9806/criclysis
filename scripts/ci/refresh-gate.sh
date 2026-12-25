#!/usr/bin/env bash
# Decide whether this hour's data refresh runs (.github/workflows/refresh.yml).
#
#   EVENT=schedule PROBE_STATUS=ok MARKER=3f2a... DAY_DONE=true STATE_DONE=false \
#   scripts/ci/refresh-gate.sh
#
# The refresh is scheduled every hour, but most hours Cricsheet has published
# nothing. `python -m pipeline probe` asks Cricsheet for its archives' headers
# only (no download) and reduces them to MARKER, which is empty when Cricsheet
# did not say when its files changed. Two small Actions cache entries record
# what already ran today (UTC):
#
#   DAY_DONE    refresh-day-<date> exists: today's full check has started
#   STATE_DONE  refresh-state-<date>-<marker> exists: a run has already started
#               today for exactly these archives
#
# Rules, in order:
#
#   1. Started by hand (any event but schedule): always runs.
#   2. First scheduled run of the day: always runs, whatever the probe says.
#      This is the old daily check. It applies any migration a dropped migrate
#      run missed, and a failure still turns up once a day.
#   3. The probe got no answer (unreachable, blocked): skip. The next hour asks
#      again, and tomorrow's first run checks in full.
#   4. No marker (no ETag or Last-Modified from Cricsheet): skip, so only the
#      daily check runs, as before the hourly schedule.
#   5. A run already started today for this marker: skip. A run that failed is
#      not retried every hour; the next change or tomorrow's check retries it.
#   6. Otherwise Cricsheet's files changed: run.
#
# Prints run, save_day, save_state and reason as key=value and, inside GitHub
# Actions, appends them to $GITHUB_OUTPUT and a line to $GITHUB_STEP_SUMMARY.
set -euo pipefail

event=${EVENT:-schedule}
status=${PROBE_STATUS:-}
marker=${MARKER:-}
day_done=${DAY_DONE:-false}
state_done=${STATE_DONE:-false}

run=false
save_day=false
save_state=false
if [ "$event" != schedule ]; then
  run=true
  reason="started by hand ($event): runs whatever Cricsheet says"
elif [ "$day_done" != true ]; then
  run=true
  save_day=true
  if [ -n "$marker" ]; then save_state=true; fi
  reason="first check of the day (UTC): the full check runs once a day whatever Cricsheet says"
elif [ "$status" = unreachable ] || [ "$status" = blocked ] || [ -z "$status" ]; then
  reason="could not ask Cricsheet (${status:-no answer}); the next hour asks again"
elif [ -z "$marker" ]; then
  reason="Cricsheet did not say when its files changed, so only the daily full check runs"
elif [ "$state_done" = true ]; then
  reason="nothing new on Cricsheet since the last check"
else
  run=true
  save_state=true
  reason="Cricsheet's files changed since the last check"
fi

for kv in "run=$run" "save_day=$save_day" "save_state=$save_state" "reason=$reason"; do
  echo "$kv"
  if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "$kv" >>"$GITHUB_OUTPUT"; fi
done
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  if [ "$run" = true ]; then verdict="**Refresh runs.**"; else verdict="**Skipped this hour.**"; fi
  echo "$verdict ${reason^}." >>"$GITHUB_STEP_SUMMARY"
fi
