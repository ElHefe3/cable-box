# services/api

Rails API: items, photos, boxes and the identification job queue. PostgreSQL for data, Active Storage for photos on an S3-compatible bucket (the `s3` service in `config/storage.yml`, configured from `S3_*` environment variables; disk in dev and tests).

Design: [ADR 0002](../../docs/adr/0002-server-repo-pipeline-distribution.md). Scaffold ticket: `decl-blr.31`. No domain logic yet.

## Endpoints

| Path | Auth | Returns |
| --- | --- | --- |
| `GET /health` | none | `{"status":"ok","service":"cables-api","version":"…"}` (version from `CABLES_VERSION`) |
| `GET /capabilities` | phone or agent | `{service, version, api_version, features, max_upload_bytes}`; uploads above the limit get 413. |

## Test

Needs a PostgreSQL server. Disposable one with Docker, then run the suite:

```bash
docker run -d --name cables-test-pg -e POSTGRES_PASSWORD=dev-only -p 54329:5432 postgres:17
export DATABASE_URL=postgresql://postgres:dev-only@localhost:54329/cables_test
bin/rails db:create
bin/rails test
```

Verified on Windows with Ruby 3.4 (run `ruby bin/rails ...` if `bin/rails` picks another Ruby). The container image and CI are separate tickets (`decl-blr.34`, `decl-blr.33`).

## Endpoints in the tracer-bullet subset

All except `/health` need `Authorization: Bearer <token>`. Phones use a token from pairing (below), the agent uses `MCP_API_TOKEN`. Errors are `{"error":{"code","message"}}`.

| Call | Who | What |
| --- | --- | --- |
| `POST /uploads` | phone | Raw image body with `Idempotency-Key` and `X-Content-SHA256`. Stores the photo once per key, creates an item and a queued job, returns `{id, sha256, job_id}`. |
| `GET /items`, `GET /items/{id}` | both | Items with status, disposition and the agent result. `GET /items` searches: `q` (literal text over name, notes, type and the agent result), `box_id`, `disposition`, `status`, `limit`. `GET /boxes?q=` searches label, description and code. |
| `GET /boxes`, `GET /boxes/{id}` | both | Boxes with their item ids. `GET /boxes?code=BOX-XXXX` finds one by code. The agent token reads so the MCP viewing tools can say what is in a box; creating, editing and deleting are the phone's. |
| `GET /items/{id}/photo`, `GET /items/{id}/photos/{photo_id}` | both | The item's photos. |
| `GET /jobs/{id}` | both | Job status. |
| `POST /jobs/claim` | agent | Atomically claims the oldest queued job (204 when none). |
| `GET /jobs/{id}/photo` | agent | The photo bytes. |
| `POST /jobs/{id}/result` | agent | JSON validated against `contracts/schemas/identification-result.schema.json`. |
| `POST /jobs/{id}/fail` | agent | Marks a claimed job failed with a reason. A claim older than 15 minutes is taken back automatically; after 3 abandoned attempts the job fails by itself. |
| `POST /items/{id}/retry` | phone | Puts a failed identification back in the queue. |
| `POST /items/{id}/resubmit` | phone | Puts a finished identification (identified, needs human or failed) back in the queue, with an optional `prompt` hint of up to 500 characters that the agent reads. 409 while it is already waiting. |
| `POST /items/{id}/identify` | phone | "Identify now": sends the identification webhook (202). 409 `webhook_not_configured` or `not_queued`. See [ADR 0007](../../docs/adr/0007-identification-webhook.md). |
| `PATCH /settings` | phone | `{auto_identify: true|false}`: send the webhook for every new photo. Needs the webhook configured. |
| `PATCH /items/{id}` | phone | The owner's edits: `name`, `notes`, `kind`, `disposition`, `box_id` and `fields` (the owner's changes and additions to the agent's fields, see [ADR 0006](../../docs/adr/0006-any-item-and-ai-chosen-fields.md)). Items read back with `kind` and the merged `fields`, each marked `ai` or `owner`. Never changes the agent's result. |
| `DELETE /items/{id}` | phone | Deletes the item, its photos and its job. |
| `DELETE /boxes/{id}` | phone | Deletes a box. Its items stay and are no longer in a box. |
| `POST /items` | phone | Creates an item by hand (name, notes, cable_type), with no photo and no identification job. |
| `POST /items/{id}/photos` | phone | Adds another photo (same headers as `/uploads`). An unsure or failed identification goes back to the queue. `GET /items/{id}/photos/{photo_id}` returns it; agents use `GET /jobs/{id}/photos/{photo_id}`. |

Box codes are never reused.

## Pairing a phone

On the server: `bin/rails pairing:create` prints a one-time code (valid 15 minutes, works once) and, when `CABLES_PUBLIC_URL` is set, a QR code the phone can scan (`cables-pair://CODE?server=URL`). The phone sends it to `POST /pairing/redeem` and gets a device token, which is shown once; only its digest is stored. `bin/rails devices:list` shows paired phones and `bin/rails "devices:revoke[ID]"` locks one out immediately.

## Identification webhook (optional)

Set `IDENTIFY_WEBHOOK_URL` and `IDENTIFY_WEBHOOK_SECRET` in the server's `.env` and the app shows **Identify now** on queued items and an automatic switch in Settings. The server posts a small JSON nudge; the agent still claims jobs over MCP. Nothing is sent without both variables, and no photo or personal data is ever in the message.

```
POST <IDENTIFY_WEBHOOK_URL>
Content-Type: application/json
X-Cables-Timestamp: 1790000000
X-Cables-Signature: sha256=<hex>

{"event":"identification.requested","queued":2,"job_ids":["..."],"sent_at":"2026-11-29T09:00:00Z"}
```

Verify it in the receiver (Ruby; any language works): compute `HMAC-SHA256(secret, "#{timestamp}.#{raw_body}")` as hex, compare in constant time with the header, and reject a timestamp older than a few minutes. Answer with any 2xx. A non-2xx answer or a timeout is retried twice, 30 seconds apart. The receiver then starts the agent, which calls `claim_jobs` as usual.
