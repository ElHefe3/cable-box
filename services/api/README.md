# services/api

Rails API: items, photos, boxes and the identification job queue. PostgreSQL for data, Active Storage for photos on an S3-compatible bucket (the `s3` service in `config/storage.yml`, configured from `S3_*` environment variables; disk in dev and tests).

Design: [ADR 0002](../../docs/adr/0002-server-repo-pipeline-distribution.md). Scaffold ticket: `decl-blr.31`. No domain logic yet.

## Endpoints

| Path | Auth | Returns |
| --- | --- | --- |
| `GET /health` | none | `{"status":"ok","service":"cables-api","version":"…"}` (version from `CABLES_VERSION`) |

## Test

Needs a PostgreSQL server. Disposable one with Docker, then run the suite:

```bash
docker run -d --name cables-test-pg -e POSTGRES_PASSWORD=dev-only -p 54329:5432 postgres:17
export DATABASE_URL=postgresql://postgres:dev-only@localhost:54329/cables_test
bin/rails db:create
bin/rails test
```

Verified on Windows with Ruby 3.4 (run `ruby bin/rails ...` if `bin/rails` picks another Ruby). The container image and CI are separate tickets (`decl-blr.34`, `decl-blr.33`).
