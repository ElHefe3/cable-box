# Backup and restore

Two things hold your data: the PostgreSQL database (items, boxes, results, paired phones) and the photo bucket. A bucket listing is not a backup and neither is a running database. Back up both, together, and prove a restore works before you trust it with photos you care about.

## What it does

`deploy/backup/backup.sh DEST` writes one folder:

| File | What |
| --- | --- |
| `db.dump` | `pg_dump` in custom format (compressed, selectively restorable) |
| `photos/` | a copy of every object in the bucket (`aws s3 sync`, works with any S3-compatible store) |
| `MANIFEST.txt` | when it was taken, the dump's size and SHA-256, how many photo files |

`deploy/backup/restore.sh SRC --yes` puts it back: it stops the API, drops and recreates the database, restores the dump, makes the bucket match the backup (`--delete`: objects not in the backup are removed), starts the API and waits for `/health`. Without `--yes` it refuses and explains. **It replaces what is there**, so use it for recovery, not for copying data around.

## Run a backup

From the folder with `compose.yaml` and `.env` on the server:

```sh
set -a; . ./.env; set +a
sh backup/backup.sh /srv/cables-backups/$(date +%F)
```

It needs Docker (or Podman: `ENGINE=podman`) and pulls `amazon/aws-cli` for the bucket step. The bucket settings are the `S3_*` ones already in `.env`. Copy the finished folder somewhere that is not this machine: a second disk, another computer or an external drive. A backup on the same disk as the data does not survive that disk.

### Schedule it

A systemd timer, nightly:

```ini
# /etc/systemd/system/cables-backup.service
[Service]
Type=oneshot
WorkingDirectory=/srv/cables
EnvironmentFile=/srv/cables/.env
ExecStart=/bin/sh -c 'sh backup/backup.sh /srv/cables-backups/$(date +%%F) && find /srv/cables-backups -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +'
```

```ini
# /etc/systemd/system/cables-backup.timer
[Timer]
OnCalendar=*-*-* 03:30:00
Persistent=true
[Install]
WantedBy=timers.target
```

This keeps 14 days. Check `journalctl -u cables-backup` now and then, and look at a `MANIFEST.txt`: a backup that quietly produces an empty folder is worse than none.

## Restore

```sh
set -a; . ./.env; set +a
sh backup/restore.sh /srv/cables-backups/2026-11-28 --yes
```

Phones stay paired: device tokens are in the database and come back with it.

## What was proven, and what was not

On 2026-11-28 throwaway containers stood in for the server: PostgreSQL, a SeaweedFS S3 gateway as the bucket and the API image built from this repository. A phone was paired, a photo uploaded through the API (so it went into the bucket through the same S3 settings production uses) and an item edited. Then `backup.sh` ran, the database and the bucket were destroyed, `restore.sh` ran, and the API came back healthy with the same paired token, the same item and name, and a photo whose bytes hash identically. `restore.sh` also refused to run without `--yes`.

Not proven: your real object store (Garage) and your real PostgreSQL volume, a backup taken while phones are uploading (the dump is consistent, but photos uploaded between the two steps may be in the bucket and missing from the database or the other way round: run backups at a quiet time), very large buckets, and restoring onto a different machine. Do one restore on the real server into a spare database before relying on this.
