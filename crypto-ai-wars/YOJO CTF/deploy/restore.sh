#!/bin/sh
# Restore a PostgreSQL backup. Usage:
#   sh deploy/restore.sh /backups/caw_YYYYMMDDTHHMMSSZ.sql.gz [target_db]
# Restore into a SEPARATE test database first to verify recoverability before
# ever touching the live competition database.
set -eu

FILE="${1:?usage: restore.sh <backup.sql.gz> [target_db]}"
TARGET="${2:-${POSTGRES_DB:-cryptoaiwars}_restore_test}"

echo "[restore] creating target database ${TARGET}"
createdb -h postgres -U "${POSTGRES_USER:-caw}" "${TARGET}" || true

echo "[restore] loading ${FILE} into ${TARGET}"
gunzip -c "${FILE}" | psql -h postgres -U "${POSTGRES_USER:-caw}" -d "${TARGET}"

echo "[restore] row sanity check:"
psql -h postgres -U "${POSTGRES_USER:-caw}" -d "${TARGET}" -c \
  "SELECT 'users' t, count(*) FROM users UNION ALL SELECT 'score_events', count(*) FROM score_events;"
echo "[restore] complete — verify the counts above, then promote if correct."
