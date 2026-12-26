#!/bin/sh
# PostgreSQL backup. Writes a timestamped compressed dump and prunes old ones.
# A backup is NOT considered successful until its recoverability is tested
# (see deploy/restore.sh and docs/DEPLOYMENT.md "Verify a restore").
set -eu

STAMP=$(date -u +%Y%m%dT%H%M%SZ)
OUT="/backups/caw_${STAMP}.sql.gz"
RETAIN="${BACKUP_RETAIN:-14}"

echo "[backup] dumping to ${OUT}"
pg_dump -h postgres -U "${POSTGRES_USER:-caw}" -d "${POSTGRES_DB:-cryptoaiwars}" \
  | gzip -9 > "${OUT}"

echo "[backup] pruning backups older than ${RETAIN} days"
find /backups -name 'caw_*.sql.gz' -type f -mtime "+${RETAIN}" -delete || true
echo "[backup] done"
