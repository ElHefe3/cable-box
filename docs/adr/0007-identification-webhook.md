# 0007 — An identification webhook that nudges the agent

Status: **Accepted** on 2026-11-29 under the owner's standing instruction to proceed autonomously on the MVP.
Ticket: decl-01k

## Context

Identification is done by an agent that claims jobs over MCP (ADR 0001). There is no model inside the app or the server, by design. The cost of that is latency: nothing happens until the agent next looks at the queue. The owner wants to start identification from the app when they choose, and optionally have every new photo start it.

## Options considered

1. **A model inside the server.** Instant, but it is the thing the owner chose not to have: keys, cost and a second path for results.
2. **The phone calls the agent directly.** The phone would hold a second credential and know the agent's address, and the agent's address would be in an app that may be public.
3. **The server sends a signed webhook, and the agent still pulls the job over MCP** (chosen).

## Decision

- The server posts a small signed JSON message to `IDENTIFY_WEBHOOK_URL` when asked. Both `IDENTIFY_WEBHOOK_URL` and `IDENTIFY_WEBHOOK_SECRET` live only in the server's `.env`. With either missing there is no webhook, the app hides the button and everything works as before.
- **The message is a nudge, not a job.** It carries `event`, the number of queued jobs, up to 50 job ids and a timestamp. It never carries photos, names or fields. The receiver starts the agent, and the agent calls `claim_jobs` and `submit_result` over MCP. The queue stays the only way a result gets in.
- **Signature.** `X-Cables-Signature: sha256=<hex>` is HMAC-SHA256 of `"<X-Cables-Timestamp>.<body>"` with the shared secret. The receiver should reject a timestamp more than a few minutes old.
- **Two triggers, both opt-in by the owner.**
  - `POST /items/{id}/identify` ("Identify now" on a queued item), phone token only.
  - `PATCH /settings {auto_identify: true}` makes every new upload, extra photo that re-queues a job, and retry send the webhook. The switch is stored on the server so it follows the owner across phones. It cannot be turned on while no webhook is configured.
- **No flooding.** At most one webhook per 10 seconds, whatever the trigger. A tap inside the gap is reported as `throttled` and is not an error: the receiver claims every queued job, so the earlier webhook already covers it.
- **Failure is harmless.** Delivery runs as a background job with a 5 second timeout and up to 3 attempts 30 seconds apart. A failed webhook never changes a job: it stays queued, and the agent's normal polling still finds it. The delivery job also skips sending when nothing is queued any more.
- `GET /capabilities` reports `identify_webhook: {configured, auto}` so the app knows what to show. It never reveals the URL or the secret.

## Consequences

- The receiver must be reachable from the server. A private address on the same network is fine; nothing needs to be exposed to the internet.
- The phone app's allow-list gained `POST /items/{id}/identify`, `PATCH /settings` and `GET /capabilities`.
- Rails' default in-process job queue is used. A webhook queued when the server restarts is lost, and the agent's polling covers that.
- Not decided here: what the receiver is. A small script that runs the agent when called is enough; `services/api/README.md` shows how to verify the signature.
