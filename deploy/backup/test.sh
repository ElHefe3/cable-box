#!/bin/bash
# Proves backup.sh and restore.sh with throwaway containers (Docker needed, about 5 minutes the first time):
# Postgres, SeaweedFS (an S3 API) and the API image built from this checkout. Uploads a photo, backs up,
# destroys the database and the bucket, restores, and checks the token, item and photo bytes are back.
set -u
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
cd "$ROOT" || exit 1; mkdir -p tmp
export MSYS_NO_PATHCONV=1
NET=bt-net; PORT=3077
say() { echo; echo "=== $*"; }
fail() { echo "FAILED: $*"; exit 1; }
cleanup() { docker rm -fv bt-api bt-db bt-minio >/dev/null 2>&1; docker network rm $NET >/dev/null 2>&1; }
cleanup
docker network create $NET >/dev/null

say "build the API image from this checkout"
docker build -q -f deploy/Containerfile --build-arg CABLES_VERSION=bt -t cables-api:bt . >/dev/null || fail "image build"

KEY=btkey; SECRET=btsecret12345
aws() { docker run --rm --network $NET -e AWS_ACCESS_KEY_ID=$KEY -e AWS_SECRET_ACCESS_KEY=$SECRET -e AWS_DEFAULT_REGION=us-east-1 docker.io/amazon/aws-cli --endpoint-url http://bt-minio:8333 "$@"; }
start_db() { docker run -d --name bt-db --network $NET -e POSTGRES_USER=cables -e POSTGRES_PASSWORD=btpass -e POSTGRES_DB=cables postgres:17 >/dev/null; until docker exec bt-db pg_isready -U cables >/dev/null 2>&1; do sleep 1; done; sleep 2; }

say "start Postgres, MinIO and the API"
start_db
docker run -d --name bt-minio --network $NET docker.io/chrislusf/seaweedfs server -dir=/data -s3 -s3.port=8333 >/dev/null
sleep 15
aws s3 mb s3://photos >/dev/null || fail "make bucket"
docker run -d --name bt-api --network $NET -p $PORT:3000 \
  -e SECRET_KEY_BASE=$(head -c 48 /dev/urandom | od -An -tx1 | tr -d ' \n') -e DATABASE_URL=postgres://cables:btpass@bt-db:5432/cables \
  -e STORAGE_SERVICE=s3 -e S3_ENDPOINT=http://bt-minio:8333 -e S3_BUCKET=photos -e S3_REGION=us-east-1 \
  -e S3_ACCESS_KEY_ID=$KEY -e S3_SECRET_ACCESS_KEY=$SECRET -e MCP_API_TOKEN=bt-agent cables-api:bt >/dev/null
for i in $(seq 1 40); do curl -fsS -m 3 localhost:$PORT/health >/dev/null 2>&1 && break; sleep 3; done
curl -fsS localhost:$PORT/health || fail "API did not start"; echo

say "pair a phone and upload a photo (stored in MinIO through the real S3 settings)"
CODE=$(docker exec bt-api bin/rails pairing:create 2>&1 | sed -n 's/^Pairing code: //p' | tr -d '\r ')
TOKEN=$(curl -fsS -X POST localhost:$PORT/pairing/redeem -H 'Content-Type: application/json' -d "{\"code\":\"$CODE\",\"name\":\"backup test\"}" | sed 's/.*"token":"\([^"]*\)".*/\1/')
[ -n "$TOKEN" ] || fail "pairing"
printf 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==' | base64 -d > tmp/bt-photo.png
echo "backup-test-marker" >> tmp/bt-photo.png
SHA=$(sha256sum tmp/bt-photo.png | cut -d' ' -f1)
UP=$(curl -fsS -X POST localhost:$PORT/uploads -H "Authorization: Bearer $TOKEN" -H "Idempotency-Key: $(cat /proc/sys/kernel/random/uuid 2>/dev/null || echo bt-key-1)" -H "X-Content-SHA256: $SHA" -H 'Content-Type: image/png' --data-binary @tmp/bt-photo.png)
ITEM=$(echo "$UP" | sed 's/.*"id":"\([^"]*\)".*/\1/'); echo "item $ITEM"
curl -fsS -X PATCH localhost:$PORT/items/$ITEM -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"name":"Backup test lead","disposition":"keep"}' >/dev/null || fail "edit item"
GOT=$(curl -fsS localhost:$PORT/items/$ITEM/photo -H "Authorization: Bearer $TOKEN" | sha256sum | cut -d' ' -f1)
[ "$GOT" = "$SHA" ] || fail "photo round trip before backup"
echo "photo reads back with the same hash; objects in the bucket: $(aws s3 ls s3://photos --recursive | wc -l)"

say "BACKUP with deploy/backup/backup.sh"
rm -rf /tmp/bt-backup
export S3_ENDPOINT=http://bt-minio:8333 S3_BUCKET=photos S3_ACCESS_KEY_ID=$KEY S3_SECRET_ACCESS_KEY=$SECRET S3_REGION=us-east-1 S3_DOCKER_ARGS="--network $NET"
DB_EXEC="docker exec -i bt-db" sh deploy/backup/backup.sh /tmp/bt-backup || fail "backup"

say "DISASTER: destroy the database and empty the bucket"
docker stop bt-api >/dev/null; docker rm -fv bt-db >/dev/null; start_db
aws s3 rm s3://photos --recursive >/dev/null
echo "database tables now: $(docker exec bt-db psql -U cables -d cables -tAc "select count(*) from information_schema.tables where table_schema='public'")"
echo "objects in the bucket now: $(aws s3 ls s3://photos --recursive | wc -l)"

say "RESTORE with deploy/backup/restore.sh (and the refusal without --yes)"
DB_EXEC="docker exec -i bt-db" API_STOP="docker stop bt-api" API_START="docker start bt-api" HEALTH_URL=http://localhost:$PORT/health sh deploy/backup/restore.sh /tmp/bt-backup && fail "restore ran without --yes"
echo "(refused without --yes, as intended)"
DB_EXEC="docker exec -i bt-db" API_STOP="docker stop bt-api" API_START="docker start bt-api" HEALTH_URL=http://localhost:$PORT/health sh deploy/backup/restore.sh /tmp/bt-backup --yes || fail "restore"

say "VERIFY: the same phone token, item, name, disposition and photo bytes are back"
curl -fsS localhost:$PORT/items/$ITEM -H "Authorization: Bearer $TOKEN" | grep -o '"name":"[^"]*","notes":null,"cable_type":null\|"disposition":"[a-z]*"\|"name":"[^"]*"' | head -3
GOT=$(curl -fsS localhost:$PORT/items/$ITEM/photo -H "Authorization: Bearer $TOKEN" | sha256sum | cut -d' ' -f1)
[ "$GOT" = "$SHA" ] && echo "PASS: photo bytes identical after restore ($GOT)" || fail "photo differs after restore"
curl -fsS localhost:$PORT/items -H "Authorization: Bearer $TOKEN" | grep -q "Backup test lead" && echo "PASS: item data restored" || fail "item missing after restore"
cleanup; rm -rf /tmp/bt-backup tmp/bt-photo.png
echo "ALL PASSED"
