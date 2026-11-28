#!/bin/sh
# Restore a backup made by backup.sh.  Usage: restore.sh SRC_DIR --yes
#
# DESTRUCTIVE: it replaces the database and puts the backed-up photos back into the bucket.
# It stops the API first and starts it again at the end. Without --yes it only explains itself.
#
# Knobs (environment, with defaults): the same as backup.sh, plus
#   API_STOP, API_START   how to stop and start the API   (docker compose stop api / up -d api)
#   HEALTH_URL            checked after the restart        (http://127.0.0.1:3000/health)
set -eu

SRC=${1:?usage: restore.sh SRC_DIR --yes}
[ "${2:-}" = "--yes" ] || { echo "This replaces the database and the bucket contents with $SRC. Run again with --yes to do it." >&2; exit 2; }
[ -s "$SRC/db.dump" ] || { echo "$SRC/db.dump not found: is this a backup folder?" >&2; exit 1; }

ENGINE=${ENGINE:-docker}
DB_EXEC=${DB_EXEC:-"$ENGINE compose exec -T db"}
DB_USER=${DB_USER:-cables}
DB_NAME=${DB_NAME:-cables}
API_STOP=${API_STOP:-"$ENGINE compose stop api"}
API_START=${API_START:-"$ENGINE compose up -d api"}
HEALTH_URL=${HEALTH_URL:-http://127.0.0.1:3000/health}
: "${S3_ENDPOINT:?set S3_ENDPOINT}" "${S3_BUCKET:?set S3_BUCKET}" "${S3_ACCESS_KEY_ID:?set S3_ACCESS_KEY_ID}" "${S3_SECRET_ACCESS_KEY:?set S3_SECRET_ACCESS_KEY}"
HOST_SRC=$(cd "$SRC" && { pwd -W 2>/dev/null || pwd; })

s3() {
  # shellcheck disable=SC2086
  MSYS_NO_PATHCONV=1 $ENGINE run --rm -e AWS_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID" -e AWS_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY" \
    -e AWS_DEFAULT_REGION="${S3_REGION:-garage}" -v "$HOST_SRC:/backup:ro" ${S3_DOCKER_ARGS:-} \
    docker.io/amazon/aws-cli --endpoint-url "$S3_ENDPOINT" "$@"
}

[ -f "$SRC/MANIFEST.txt" ] && { echo "restoring:"; cat "$SRC/MANIFEST.txt"; }

echo "1/4 stopping the API"
$API_STOP

echo "2/4 database"
# Connect to the maintenance database to drop and recreate the application one.
$DB_EXEC psql -U "$DB_USER" -d postgres -v ON_ERROR_STOP=1 -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = '$DB_NAME' and pid <> pg_backend_pid()" > /dev/null
$DB_EXEC psql -U "$DB_USER" -d postgres -v ON_ERROR_STOP=1 -c "drop database if exists \"$DB_NAME\"" -c "create database \"$DB_NAME\" owner \"$DB_USER\""
$DB_EXEC pg_restore -U "$DB_USER" -d "$DB_NAME" --no-owner --exit-on-error < "$SRC/db.dump"

echo "3/4 photos"
# Make the bucket match the backup (objects that are not in the backup are removed).
s3 s3 sync /backup/photos "s3://$S3_BUCKET" --delete --only-show-errors

echo "4/4 starting the API"
$API_START
waited=0
until curl -fsS -m 5 "$HEALTH_URL" > /dev/null 2>&1; do
  waited=$((waited + 3)); [ "$waited" -lt 90 ] || { echo "the API did not become healthy within 90 s" >&2; exit 1; }
  sleep 3
done
echo "restore complete, API healthy"
