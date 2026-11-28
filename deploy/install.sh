#!/bin/sh
# One-shot server install for the Cable box API. Run it once, as root, on the machine that will host it:
#
#   curl -fsSLO https://raw.githubusercontent.com/ElHefe3/cable-box/main/deploy/install.sh
#   sudo sh install.sh
#
# It needs Docker with the compose plugin, curl, openssl and systemd. It asks for your photo bucket's
# settings (typed here, never stored anywhere but the server's .env, mode 600), then it:
#   1. downloads compose.yaml, the updater and the backup scripts into CABLES_DIR (default /srv/cables)
#   2. writes .env with freshly generated database, Rails and agent secrets
#   3. checks the bucket with a throwaway canary object
#   4. starts the database and, if the image is published, the API
#   5. installs and starts the updater timer (every five minutes) and a nightly backup timer
# Run it again any time: an existing .env is kept, files are refreshed. It never deletes data.
#
# Knobs (environment): CABLES_DIR, BACKUP_DIR (default CABLES_DIR/backups), BASE_URL (where to download
# from), CABLES_PORT, SKIP_S3_CHECK=1, S3_FROM_FILE (a file with the S3_* lines, to skip typing them).
set -eu

CABLES_DIR=${CABLES_DIR:-/srv/cables}
CABLES_PORT=${CABLES_PORT:-3000}   # host port on 127.0.0.1; change it if 3000 is taken
BACKUP_DIR=${BACKUP_DIR:-$CABLES_DIR/backups}
BASE_URL=${BASE_URL:-https://raw.githubusercontent.com/ElHefe3/cable-box/main/deploy}

say() { printf '\n== %s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

# As root it installs system-wide timers; as an ordinary user in the docker group (with lingering
# enabled) it installs user timers and needs no password.
if [ "$(id -u)" -eq 0 ]; then
  UNIT_DIR=/etc/systemd/system; SCTL="systemctl"
else
  UNIT_DIR="$HOME/.config/systemd/user"; SCTL="systemctl --user"; mkdir -p "$UNIT_DIR"
fi
for c in docker curl openssl systemctl; do command -v "$c" >/dev/null 2>&1 || die "$c is required but not installed"; done
docker compose version >/dev/null 2>&1 || die "the docker compose plugin is required"
HAVE_TTY=0; (: </dev/tty) 2>/dev/null && HAVE_TTY=1

ask() { # ask VAR "prompt" [default]
  _def=${3:-}
  if [ -n "$_def" ]; then printf '%s [%s]: ' "$2" "$_def" >/dev/tty; else printf '%s: ' "$2" >/dev/tty; fi
  IFS= read -r _v </dev/tty || true
  eval "$1=\${_v:-\$_def}"
}
ask_secret() {
  printf '%s: ' "$2" >/dev/tty
  stty -echo </dev/tty; IFS= read -r _v </dev/tty || true; stty echo </dev/tty; printf '\n' >/dev/tty
  eval "$1=\$_v"
}

say "1/5 files in $CABLES_DIR"
mkdir -p "$CABLES_DIR/updater" "$CABLES_DIR/backup" "$BACKUP_DIR"
for f in compose.yaml updater/update.sh backup/backup.sh backup/restore.sh; do
  curl -fsSL "$BASE_URL/$f" -o "$CABLES_DIR/$f.new" || die "could not download $BASE_URL/$f"
  mv "$CABLES_DIR/$f.new" "$CABLES_DIR/$f"
done
# Keep the database next to the other data instead of in Docker's own folder.
mkdir -p "$CABLES_DIR/data/db"
# The postgres image runs as uid 999; a container fixes the ownership whoever runs this script.
docker run --rm -v "$CABLES_DIR/data:/d" docker.io/library/postgres:17 sh -c 'chown 999:999 /d/db && chmod 700 /d/db' >/dev/null
cat > "$CABLES_DIR/compose.override.yaml" <<'EOF'
services:
  db:
    volumes:
      - ./data/db:/var/lib/postgresql/data
EOF
chmod 755 "$CABLES_DIR/updater/update.sh" "$CABLES_DIR/backup/backup.sh" "$CABLES_DIR/backup/restore.sh"

say "2/5 .env"
if [ -f "$CABLES_DIR/.env" ]; then
  echo "keeping the existing $CABLES_DIR/.env"
else
  if [ -n "${S3_FROM_FILE:-}" ]; then
    # shellcheck disable=SC1090
    . "$S3_FROM_FILE"
    echo "bucket settings read from $S3_FROM_FILE"
  else
    echo "Photo bucket (S3-compatible). Create a bucket and a key limited to it first: deploy/bucket.md."
    ask S3_ENDPOINT "S3 endpoint URL (https://...)"
    ask S3_BUCKET "Bucket name" "cables-photos"
    ask S3_REGION "Region" "garage"
    ask S3_ACCESS_KEY_ID "Access key id"
    ask_secret S3_SECRET_ACCESS_KEY "Secret access key (hidden)"
  fi
  if [ -z "${CABLES_PUBLIC_URL:-}" ] && [ "$HAVE_TTY" = 1 ]; then ask CABLES_PUBLIC_URL "HTTPS address phones will use (https://..., blank to set later)"; fi
  CABLES_PUBLIC_URL=${CABLES_PUBLIC_URL:-}
  [ -n "$S3_ENDPOINT" ] && [ -n "$S3_ACCESS_KEY_ID" ] && [ -n "$S3_SECRET_ACCESS_KEY" ] || die "the bucket settings are required"
  case "$CABLES_PUBLIC_URL" in https://*|"") ;; *) die "the public address must start with https://" ;; esac
  umask 077
  {
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
    echo "SECRET_KEY_BASE=$(openssl rand -hex 64)"
    echo "MCP_API_TOKEN=$(openssl rand -hex 32)"
    echo "STORAGE_SERVICE=s3"
    echo "S3_ENDPOINT=$S3_ENDPOINT"
    echo "S3_BUCKET=$S3_BUCKET"
    echo "S3_REGION=$S3_REGION"
    echo "S3_FORCE_PATH_STYLE=true"
    echo "S3_ACCESS_KEY_ID=$S3_ACCESS_KEY_ID"
    echo "S3_SECRET_ACCESS_KEY=$S3_SECRET_ACCESS_KEY"
    echo "CABLES_PUBLIC_URL=$CABLES_PUBLIC_URL"
    echo "RAILS_LOG_TO_STDOUT=true"
    echo "CABLES_PORT=$CABLES_PORT"
  } > "$CABLES_DIR/.env"
  chmod 600 "$CABLES_DIR/.env"
  echo "wrote $CABLES_DIR/.env (mode 600)"
fi

say "3/5 bucket check"
if [ "${SKIP_S3_CHECK:-0}" = 1 ]; then
  echo "skipped"
else
  # shellcheck disable=SC1091
  ( set -a; . "$CABLES_DIR/.env"; set +a
    key="canary/install-$(date +%s).txt"; tmp=$(mktemp); echo canary > "$tmp"
    aws() { docker run --rm -v "$tmp:/c.txt:ro" -e AWS_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID" -e AWS_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY" \
      -e AWS_DEFAULT_REGION="${S3_REGION:-garage}" docker.io/amazon/aws-cli --endpoint-url "$S3_ENDPOINT" "$@"; }
    aws s3 cp /c.txt "s3://$S3_BUCKET/$key" --only-show-errors && aws s3 rm "s3://$S3_BUCKET/$key" --only-show-errors
    rm -f "$tmp" ) || die "could not write to the bucket with those settings (re-run with a corrected $CABLES_DIR/.env, or SKIP_S3_CHECK=1)"
  echo "bucket accepts writes and deletes"
fi

say "4/5 start"
cd "$CABLES_DIR"
if ! docker compose ps --status running --services 2>/dev/null | grep -qx api; then
  ss -ltn 2>/dev/null | grep -q "[:.]$CABLES_PORT " && die "port $CABLES_PORT is already in use on this machine; run again with CABLES_PORT=<free port>"
fi
docker compose up -d db
if docker compose pull api >/dev/null 2>&1; then
  docker compose up -d api
  waited=0
  until curl -fsS -m 5 http://127.0.0.1:$CABLES_PORT/health >/dev/null 2>&1; do
    waited=$((waited + 3)); [ "$waited" -lt 120 ] || die "the API did not become healthy: docker compose logs api"
    sleep 3
  done
  echo "API healthy on 127.0.0.1:$CABLES_PORT"
else
  echo "the API image is not available yet (not promoted, or the package is private and this machine is not logged in to ghcr.io)."
  echo "Run the 'deploy' workflow in GitHub Actions; the updater below will pick it up. The database is already running."
fi

say "5/5 timers"
cat > "$UNIT_DIR/cables-updater.service" <<EOF
[Unit]
Description=Cable box API updater (pull the promoted image, health check, roll back)
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
Environment=CABLES_DIR=$CABLES_DIR
Environment=HEALTH_URL=http://127.0.0.1:$CABLES_PORT/health
ExecStart=/bin/sh $CABLES_DIR/updater/update.sh
EOF
cat > "$UNIT_DIR/cables-updater.timer" <<EOF
[Unit]
Description=Check for a new Cable box API image every five minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
RandomizedDelaySec=30

[Install]
WantedBy=timers.target
EOF
cat > "$UNIT_DIR/cables-backup.service" <<EOF
[Unit]
Description=Cable box nightly backup (database and photos), keeps 14 days
[Service]
Type=oneshot
WorkingDirectory=$CABLES_DIR
EnvironmentFile=$CABLES_DIR/.env
ExecStart=/bin/sh -c 'sh backup/backup.sh "$BACKUP_DIR/\$(date +%%F)" && find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +'
EOF
cat > "$UNIT_DIR/cables-backup.timer" <<EOF
[Unit]
Description=Nightly Cable box backup

[Timer]
OnCalendar=*-*-* 03:30:00
Persistent=true

[Install]
WantedBy=timers.target
EOF
$SCTL daemon-reload
$SCTL enable --now cables-updater.timer cables-backup.timer
$SCTL list-timers 'cables-*' --no-pager || true

cat <<EOF

Done. Still to do by hand:
  - Put an HTTPS front in front of 127.0.0.1:$CABLES_PORT (reverse proxy or tunnel); the phone app refuses plain HTTP.
  - If the API is not running yet, run the 'deploy' workflow on GitHub, then: journalctl -u cables-updater -n 20
    (as an ordinary user: journalctl --user -u cables-updater -n 20)
  - Pair a phone:   cd $CABLES_DIR && docker compose exec api bin/rails pairing:create
  - Agent token for the MCP server: grep MCP_API_TOKEN $CABLES_DIR/.env
  - Backups land in $BACKUP_DIR; copy them off this machine, and try one restore (deploy/backup.md).
EOF
