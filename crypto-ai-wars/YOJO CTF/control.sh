#!/usr/bin/env bash
# Event-day control for CRYPTO AI WARS.
#
#   ./control.sh status
#   ./control.sh start | pause | resume | end | freeze | unfreeze | publish-results
#   ./control.sh announce --title "Round 2 is live" --body "Good luck!"
#   ./control.sh reset --yes          # wipe participant data for a clean start
#
# Runs the control scripts inside the running backend container.
set -euo pipefail
cd "$(dirname "$0")"

if ! docker compose ps backend --format '{{.Status}}' 2>/dev/null | grep -qi up; then
  echo "Backend is not running. Start the stack first:  ./start.sh" >&2
  exit 1
fi

cmd="${1:-status}"; shift || true
case "$cmd" in
  reset) exec docker compose exec -T backend python -m scripts.reset_data "$@" ;;
  *)     exec docker compose exec -T backend python -m scripts.competition "$cmd" "$@" ;;
esac
