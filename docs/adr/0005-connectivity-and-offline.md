# 0005: Connectivity and offline behaviour

Status: Accepted. Ticket: decl-blr.4.

## Context

The server (Rails, PostgreSQL, bucket) is the source of truth ([ADR 0001](0001-platform-and-stack.md), [ADR 0002](0002-server-repo-pipeline-distribution.md)). The phone reaches it over the home network, so it is sometimes unreachable. Full local-first, multi-device sync is out of scope for the MVP.

## Decision

- **Capture always works.** A photo is written to the phone's outbox before anything else happens, with a content hash. Nothing is lost when the server is down, the app is killed or the phone restarts.
- **Upload is idempotent.** The outbox item id is sent as `Idempotency-Key`, with `X-Content-SHA256`. The server stores a photo once per key and echoes the hash. The phone marks an item uploaded only when the echoed hash matches, so a lost reply and a retry cannot create a second copy.
- **Retry is plain.** Failed items stay in the outbox with their error and are retried on the next flush. There is no silent drop and no automatic deletion.
- **Browsing needs the server.** The item list and results are fetched from the server. The app may show the last fetched list read-only while offline, labelled as possibly out of date. It does not edit server data offline.
- **Actions that need the server say so.** Creating a box needs a connection because the server assigns the code ([ADR 0004](0004-box-qr-payload.md)). Reviewing a result and changing a disposition also need it. The app disables them with a plain message and never queues a change it cannot show the owner.
- **Single device.** One owner, one phone. Several phones may be paired, but there is no merge logic; the server's data wins.
- **Reachability.** Home network over HTTPS only for the MVP. Remote access is a later decision.

## Consequences

- The only offline write is capture, which keeps the outbox small and the failure modes few.
- Tests cover the outbox (durable save, crash recovery) and the uploader (retry, exactly once, hash check). The Rust tests run in CI.
- A later multi-device or offline-edit feature needs a new decision. It is the `later` ticket for household sync, not an extension of this one.
