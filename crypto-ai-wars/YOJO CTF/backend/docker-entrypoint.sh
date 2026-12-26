#!/usr/bin/env bash
# Backend container entrypoint: wait for Postgres, migrate, optionally seed.
set -euo pipefail

echo "[entrypoint] waiting for database..."
python - <<'PY'
import time, sys
from sqlalchemy import create_engine, text
from app.core.config import settings
for i in range(60):
    try:
        create_engine(settings.database_url).connect().execute(text("SELECT 1"))
        print("[entrypoint] database is up"); sys.exit(0)
    except Exception as e:
        print(f"[entrypoint] db not ready ({i}): {e}"); time.sleep(2)
print("[entrypoint] database never became ready"); sys.exit(1)
PY

echo "[entrypoint] running migrations..."
alembic upgrade head

if [ "${SEED_ON_START:-false}" = "true" ]; then
  echo "[entrypoint] seeding challenges..."
  python -m scripts.seed_challenges || echo "[entrypoint] seed skipped/failed (non-fatal)"
fi

echo "[entrypoint] launching: $*"
exec "$@"
