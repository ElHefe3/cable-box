# Deploying the API

Everything here runs on the server. GitHub never connects to it: the promotion workflow only publishes an image, and a timer on the server pulls it.

| File | Purpose |
| --- | --- |
| `Containerfile` | Builds the API image. Build from the repository root: `docker build -f deploy/Containerfile -t cables-api .` |
| `compose.yaml` | Runs the API and PostgreSQL. Configuration comes from a `.env` next to it (copy `.env.example`). |
| `updater/update.sh` | Pulls the promoted image, restarts the API, waits for `/health`, rolls back if it does not come up. |
| `updater/cables-updater.service`, `.timer` | systemd units that run the updater every five minutes. |
| `install.sh` | One-shot server install: downloads these files, writes `.env` with generated secrets, checks the bucket, starts the database and API, installs the updater and nightly backup timers. Works as root or as an ordinary user in the docker group (user timers). Keeps the database next to the other data. Knobs: `CABLES_DIR`, `CABLES_PORT`, `S3_FROM_FILE`. |
| `bucket.md` | How the owner creates the photo bucket and its key. |
| `backup.md`, `backup/` | Back up and restore the database and the photos; `backup/test.sh` proves it with throwaway containers. |

## First install

1. Copy `compose.yaml`, the `updater` folder and a filled-in `.env` to the server, for example into `/srv/cables`. The `.env` holds secrets; it is never committed.
2. Put an HTTPS reverse proxy in front of `127.0.0.1:3000`. Do not expose the port directly. Release builds of the phone app refuse plain HTTP.
3. Start it once by hand: `docker compose up -d`.
4. Enable the updater:

   ```sh
   sudo cp updater/cables-updater.service updater/cables-updater.timer /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now cables-updater.timer
   journalctl -u cables-updater -n 20    # what the last run did
   ```

   Edit `CABLES_DIR` and the script path in the `.service` file if you did not use `/srv/cables`. With Podman, set `ENGINE=podman` in the unit.

## What the updater does

- Nothing new: it logs "already up to date" and exits.
- A new image: it keeps the old one as `:previous`, restarts the API on the new image and waits up to 90 seconds for `/health`.
- Not healthy: it puts the old image back and exits with an error. The failed image is remembered in `.updater-bad-image`, so it is not retried every five minutes; promoting a different image clears it.
- Offline or nothing published yet: it logs that and does nothing.

This was exercised against a local registry with a good update, a no-op, and a deliberately broken image (rolled back, then skipped). It has not run against GHCR or on the real server.

## Promoting an image

Run the **deploy** workflow from the Actions tab and type `promote`. It waits for the required reviewer on the `production` environment, builds the image from `main`, pushes it to GHCR with the commit hash and moves the `production` tag. The server picks it up within five minutes. The GHCR package is private by default: either make it public or log the server in with a read-only token (`docker login ghcr.io`).
