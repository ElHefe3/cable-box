#!/bin/sh
# Back up the database and the photo bucket into one folder.  Usage: backup.sh DEST_DIR
#
# Run on the server from the folder that holds compose.yaml and .env (it reads the S3_* settings from
# the environment, so `set -a; . ./.env; set +a` first). Needs docker (or podman via ENGINE) and, for
# the bucket, the amazon/aws-cli image, which works with any S3-compatible store.
#
# Knobs (environment, with defaults):
#   DB_EXEC          how to run a command in the database container   (docker compose exec -T db)
#   DB_USER, DB_NAME database role and name                           (cables, cables)
#   ENGINE           docker or podman                                 (docker)
#   S3_DOCKER_ARGS   extra args for the aws-cli container, for example --network mynet
set -eu

DEST=${1:?usage: backup.sh DEST_DIR}
ENGINE=${ENGINE:-docker}
DB_EXEC=${DB_EXEC:-"$ENGINE compose exec -T db"}
DB_USER=${DB_USER:-cables}
DB_NAME=${DB_NAME:-cables}
: "${S3_ENDPOINT:?set S3_ENDPOINT}" "${S3_BUCKET:?set S3_BUCKET}" "${S3_ACCESS_KEY_ID:?set S3_ACCESS_KEY_ID}" "${S3_SECRET_ACCESS_KEY:?set S3_SECRET_ACCESS_KEY}"

mkdir -p "$DEST/photos"
# Absolute host path for the container mount (Windows shells need the native form).
HOST_DEST=$(cd "$DEST" && { pwd -W 2>/dev/null || pwd; })

s3() {
  # shellcheck disable=SC2086
  MSYS_NO_PATHCONV=1 $ENGINE run --rm -e AWS_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID" -e AWS_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY" \
    -e AWS_DEFAULT_REGION="${S3_REGION:-garage}" -v "$HOST_DEST:/backup" ${S3_DOCKER_ARGS:-} \
    docker.io/amazon/aws-cli --endpoint-url "$S3_ENDPOINT" "$@"
}

echo "1/3 database"
# Custom format: compressed, and pg_restore can restore it selectively.
$DB_EXEC pg_dump -U "$DB_USER" -Fc "$DB_NAME" > "$DEST/db.dump"
[ -s "$DEST/db.dump" ] || { echo "the database dump is empty" >&2; exit 1; }

echo "2/3 photos"
s3 s3 sync "s3://$S3_BUCKET" /backup/photos --only-show-errors

echo "3/3 manifest"
photos=$(find "$DEST/photos" -type f | wc -l | tr -d ' ')
{
  echo "taken: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "database: db.dump $(wc -c < "$DEST/db.dump" | tr -d ' ') bytes sha256 $(sha256sum "$DEST/db.dump" | cut -d' ' -f1)"
  echo "photos: $photos files"
} > "$DEST/MANIFEST.txt"
cat "$DEST/MANIFEST.txt"
echo "backup written to $DEST"
