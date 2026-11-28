#!/bin/sh
# Pull-based updater for the API (ADR 0002). Run on the server by a timer.
# Pulls the promoted image, restarts the API when it changed, waits for /health, and rolls back
# to the previous image if the new one does not become healthy. GitHub never connects here.
#
# Config (environment, with defaults):
#   CABLES_DIR     folder holding compose.yaml and .env          (default: this script's ../)
#   CABLES_IMAGE   image without tag                              (default: ghcr.io/elhefe3/cables-api)
#   HEALTH_URL     liveness URL                                   (default: http://127.0.0.1:3000/health)
#   HEALTH_WAIT    seconds to wait for healthy                    (default: 90)
#   ENGINE         docker or podman                               (default: docker)
set -u
CABLES_DIR=${CABLES_DIR:-$(cd "$(dirname "$0")/.." && pwd)}
CABLES_IMAGE=${CABLES_IMAGE:-ghcr.io/elhefe3/cables-api}
HEALTH_URL=${HEALTH_URL:-http://127.0.0.1:3000/health}
HEALTH_WAIT=${HEALTH_WAIT:-90}
ENGINE=${ENGINE:-docker}
export CABLES_IMAGE

log() { printf '%s updater: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
compose() { (cd "$CABLES_DIR" && $ENGINE compose "$@"); }

healthy() {
  waited=0
  while [ "$waited" -lt "$HEALTH_WAIT" ]; do
    if curl -fsS -m 5 "$HEALTH_URL" >/dev/null 2>&1; then return 0; fi
    sleep 3; waited=$((waited + 3))
  done
  return 1
}

BAD_FILE="$CABLES_DIR/.updater-bad-image"

current_id() { $ENGINE image inspect --format '{{.Id}}' "$CABLES_IMAGE:production" 2>/dev/null || true; }

before=$(current_id)
if ! $ENGINE pull -q "$CABLES_IMAGE:production" >/dev/null 2>&1; then
  log "cannot pull $CABLES_IMAGE:production (offline or not published yet); nothing to do"
  exit 0
fi
after=$(current_id)

# An image that already failed its health check is not retried until a different one is promoted,
# so a broken release does not restart the API every few minutes.
if [ -n "$after" ] && [ -f "$BAD_FILE" ] && [ "$(cat "$BAD_FILE")" = "$after" ]; then
  if [ -n "$before" ] && [ "$before" != "$after" ]; then $ENGINE tag "$before" "$CABLES_IMAGE:production"; fi
  log "skipping $after: it failed its health check earlier; promote a fixed image"
  exit 1
fi

if [ -n "$before" ] && [ "$before" = "$after" ] && healthy; then
  log "already up to date"
  exit 0
fi

# Keep the previous image reachable so a failed update can be undone.
if [ -n "$before" ] && [ "$before" != "$after" ]; then
  $ENGINE tag "$before" "$CABLES_IMAGE:previous"
fi

log "starting $after"
compose up -d api
if healthy; then
  rm -f "$BAD_FILE"
  log "healthy: update complete"
  exit 0
fi

log "NOT healthy after ${HEALTH_WAIT}s; rolling back"
printf '%s
' "$after" > "$BAD_FILE"
if [ -n "$before" ] && [ "$before" != "$after" ]; then
  $ENGINE tag "$CABLES_IMAGE:previous" "$CABLES_IMAGE:production"
  compose up -d api
  if healthy; then
    log "rolled back to the previous image; the new one needs a fix"
  else
    log "ROLLBACK ALSO UNHEALTHY: manual attention needed"
  fi
else
  log "no previous image to roll back to"
fi
exit 1
