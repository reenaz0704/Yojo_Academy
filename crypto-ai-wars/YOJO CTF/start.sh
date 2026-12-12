#!/usr/bin/env bash
# CRYPTO AI WARS — local launcher.
# Starts Docker (if needed), creates .env on first run, builds and runs the full
# stack (frontend + backend + postgres), waits until healthy, ensures an admin,
# and prints the link. Run it any time:   ./start.sh
set -euo pipefail

cd "$(dirname "$0")"

OVERRIDE="compose.local.yaml"
URL="http://localhost:3000"
ADMIN_EMAIL="${ADMIN_EMAIL:-admin@example.com}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-CawAdmin!2026}"
ADMIN_NAME="${ADMIN_NAME:-Admin}"

say() { printf "\033[1;36m==>\033[0m %s\n" "$1"; }

dc() { docker compose -f compose.yaml -f "$OVERRIDE" "$@"; }

# 1) Make sure the Docker daemon is running.
if ! docker info >/dev/null 2>&1; then
  say "Starting Docker Desktop..."
  if [[ "$(uname)" == "Darwin" ]]; then open -a Docker || true
  else echo "Please start the Docker daemon, then re-run ./start.sh"; exit 1; fi
  for _ in $(seq 1 60); do docker info >/dev/null 2>&1 && break; sleep 2; done
  docker info >/dev/null 2>&1 || { echo "Docker did not start in time."; exit 1; }
fi

# 2) First-run .env with freshly generated secrets (gitignored; never committed).
if [[ ! -f .env ]]; then
  say "Creating .env with generated secrets..."
  umask 077
  cat > .env <<EOF
DOMAIN=localhost
ACME_EMAIL=ops@example.com
POSTGRES_USER=caw
POSTGRES_PASSWORD=$(openssl rand -hex 16)
POSTGRES_DB=cryptoaiwars
SESSION_SECRET=$(openssl rand -hex 32)
FLAG_SECRET=$(openssl rand -hex 32)
CSRF_SECRET=$(openssl rand -hex 32)
EVENT_TIMEZONE=Asia/Kolkata
SEED_ON_START=true
EOF
fi

# 3) Build and start everything.
say "Building and starting the stack..."
dc up -d --build

# 4) Wait until the frontend reports healthy.
say "Waiting for services to become healthy..."
for _ in $(seq 1 60); do
  status="$(dc ps frontend --format '{{.Status}}' 2>/dev/null || true)"
  case "$status" in *healthy*) break;; esac
  sleep 5
done
dc ps --format '  {{.Service}}: {{.Status}}' | grep -i health || true

# 5) Ensure an admin account exists (idempotent).
say "Ensuring admin account..."
dc exec -T backend python -m scripts.init_admin \
  --email "$ADMIN_EMAIL" --name "$ADMIN_NAME" --password "$ADMIN_PASSWORD" >/dev/null 2>&1 || true

# 6) Confirm reachability and print the link.
code="$(curl -s -o /dev/null -w '%{http_code}' "$URL" || echo 000)"
echo
if [[ "$code" == "200" ]]; then
  say "CRYPTO AI WARS is running."
  echo "   Open:     $URL"
  echo "   Admin:    $ADMIN_EMAIL / $ADMIN_PASSWORD"
  echo "   Stop it:  docker compose down     (add -v to also wipe the database)"
else
  echo "Started, but $URL returned HTTP $code. Check logs:  docker compose logs -f frontend"
  exit 1
fi
