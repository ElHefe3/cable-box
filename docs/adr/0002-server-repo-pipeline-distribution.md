# 0002 — Server, repository layout, pipeline and Android distribution

Status: **Accepted** for the Rails server, the monorepo and the contract-first approach. **Proposed** for the items marked below.
Tickets: decl-blr.27 (server details), decl-blr.28 (server API), and the pipeline and distribution tickets under epic decl-blr.
Builds on: ADR 0001 (Tauri phone app, server-side data). Replaces its earlier assumption that the server might be Rust.

## Context

ADR 0001 moved the database, photos and identification queue to a server and kept Tauri on the phone. The server runs on a mini-PC in the home lab, next to the existing Garage S3-compatible object store. The workspace already has conventions for repos, tickets, deploys and private services (see the job-hunt workspace conventions and service-alignment guide); this project follows them except where noted. Its remote and CI are on GitHub, not the workspace's self-hosted Forgejo.

## Decisions

### 1. Server: Rails API on a lab mini-PC (accepted)

- A Rails app in `services/api`, running in a container on the mini-PC.
- Photos are stored through Active Storage. The storage service is chosen by configuration. Production uses an S3-compatible bucket on the existing Garage object store, with a project-specific bucket and a least-privilege access key delivered through the lab's secrets mechanism, never committed to Git. The local disk service is for development and tests. Any other S3-compatible store can be swapped in by changing the endpoint, bucket and credentials. Garage may need path-style addressing; verify.
- Rails owns all data. Nothing else reads or writes the database directly.
- Host (accepted): the main lab application host, chosen for its documented capacity and its position next to the object store. A spare machine with 8 GB of storage was ruled out because the OS alone would use most of it. The compose file stays host-agnostic so the service can move later by restoring the database and pointing the updater at the new host.
- Database (accepted): PostgreSQL in a container on the same host as the API.
- Reachability (accepted for the MVP): home network only, behind HTTPS, because Android blocks cleartext HTTP by default. Away-from-home access can come later through the lab's private VPN. A public tunnel is considered only if a cloud-hosted agent must reach the API, which decl-blr.2 decides.
- Pairing (accepted): a one-time code shown as a QR on the server's admin page, scanned by the app and exchanged for a long-lived device token kept in secure storage. Tokens are revocable per device, reusing the trusted-device pattern from the crm-workspace project. The MCP caller gets a separate scoped machine token, not a device token.

### 2. Contract first (accepted)

- `contracts/` holds the OpenAPI document and JSON Schemas, including the identification result schema (decl-blr.24).
- Rails validates requests and responses against it. The phone's Rust types are generated from it. MCP tool input and output schemas reference the same JSON Schemas.
- This replaces the shared Rust crate that a Rust server would have allowed.

### 3. Private service contract (accepted)

The API follows the workspace private-service pattern: `GET /health` (service, version, status), `GET /capabilities`, `GET /jobs/{job_id}` for identification job status, a structured error envelope (`error`, `error_code`, `error_stage`, `recommended_action`), and bearer-token authentication. The service must stay usable when the identification agent is not running; captured photos queue until it returns.

### 4. MCP server over the identification queue (accepted approach, language proposed)

- The MCP server talks to the Rails API, not to the database. Atomic job claiming is a Rails responsibility, for example with `SELECT ... FOR UPDATE SKIP LOCKED`.
- Tools are coarse and batch-friendly: list pending jobs, get a job with its photo, submit a result, mark a job failed or needs-human. This keeps an agent from needing one tool call per photo.
- Proposed: implement it as a small Rust service in the style of the existing dts-mcp project, or as a Ruby MCP SDK component inside Rails. Decide in decl-blr.2 after checking the Ruby SDK's maturity.

### 5. One repository (accepted)

```
cable-box/
  apps/cables/        Tauri 2 mobile app (src-tauri + small web UI)
  services/api/       Rails API
  services/mcp/       MCP server (language per decision 4)
  contracts/          OpenAPI and JSON Schemas
  deploy/             Containerfile, compose.yaml, env examples
  docs/adr/           ADRs
  .github/workflows/  ci.yml, deploy.yml, release workflow for the APK
```

Each declutter project is its own repository in its own folder under the declutter workspace; this repository is `cable-box`. Further apps for the same problem would be added as `apps/<name>`. The repo follows the workspace conventions: README, AGENTS.md, `.beads/`, `.gitignore`, `.env.example`, pinned tool versions in `mise.toml`, Conventional Commits with the beads id in the body. The remote is GitHub, a deliberate departure from the workspace's Forgejo default. Treat the repo as public: no secrets, real photos or real inventory data in it, and secrets are never exposed to workflows triggered from forks.

### 6. Pipeline (accepted pattern, details proposed)

- GitHub Actions on GitHub-hosted runners. `ci.yml` runs on pushes to the primary branch and on pull requests: formatting, tests for each component, contract tests and a smoke test. Path filters keep Ruby and Rust builds from triggering each other.
- `deploy.yml` is a promotion workflow, not a push. It uses `workflow_dispatch` with an explicit confirmation input and a GitHub environment with a required reviewer. It publishes the tested image to GHCR and moves the `production` tag to it. The image is built from `Containerfile`; the mini-PC runs it with `compose.yaml`.
- Pull-based deploys (accepted). GitHub never connects to the mini-PC. The mini-PC runs an updater that watches the `production` tag in GHCR, pulls a new image, restarts the service, runs a `GET /health` check and rolls back to the previous image if it fails. No inbound access from the internet is needed, and there is no self-hosted runner, which GitHub advises against for public repos because fork pull requests could run code on the home network.
- No deploy credentials in GitHub. The workflow pushes with the built-in `GITHUB_TOKEN`. If the GHCR package is private, the mini-PC holds a read-only token for pulling; if public, the image must contain no secrets, which is required anyway. Runtime configuration stays on the mini-PC in its own `.env`.
- Trade-off: GitHub cannot see the post-deploy health check, because it cannot reach the mini-PC. The updater owns the check and the rollback, and deploy status needs a way to be seen (for example the updater's log or a status endpoint).
- Android release: a tag builds a signed APK on a GitHub-hosted runner and attaches it to a GitHub Release. Tauri signs through Gradle configuration with the keystore supplied from secrets. No verified end-to-end recipe was found, so expect manual wiring. GitHub-hosted Ubuntu runners are believed to include the Android SDK; verify in the release ticket.
- The API is versioned so older APKs keep working after a deploy.

### 7. Android distribution under Google's developer verification (decl-blr.36, decided 2026-11-28)

Facts checked against Google's pages on developer.android.com (the [verification guide](https://developer.android.com/developer-verification), the [limited distribution guide](https://developer.android.com/developer-verification/guides/limited-distribution) and the [Developer Console help](https://support.google.com/android-developer-console/answer/16561738)), searched on 2026-11-28:

- Enforcement began on 30 September 2026 in Brazil, Indonesia, Singapore and Thailand. Google says it expands to all certified Android devices in 2027. The exact date for South Africa is not published on those pages; plan for early 2027.
- The limited distribution account is free, needs no government ID (a Google account and a payments profile for name and address), and has been open to everyone since August 2026. The device cap is 20 on most Google pages and 50 on one later blog post; either is far above this project's need of one or two phones. Limited accounts can migrate to full accounts, not back.
- Installs made with ADB are not subject to verification. Google also plans an advanced flow with a waiting period for experienced users.

Decision:

- **Now:** install with ADB. It needs nothing from Google and is how every build so far reached the phone.
- **Before the 2027 enforcement reaches South Africa:** the owner registers the package name `app.declutter.cables` and the release signing key under a free limited distribution account, so the app keeps installing without ADB. This is an account creation and key registration, so it is the owner's step, not an agent's.
- **Not needed:** Play Console and its fee. Revisit only if the app is shared beyond the owner's devices.
- **Dependency:** the signing key is made by the owner and kept out of the repo (see the release workflow, decl-blr.35). The package name must not change after registration.

## Identification interface (decl-blr.2)

- **Language:** Node 22 with the official MCP SDK (`@modelcontextprotocol/sdk`), plain JavaScript, no build step. The server is a thin translator, so one runtime that the repo already uses for the UI tests beats a third language. Ruby stays the API; Rust stays on the phone.
- **Where the agent runs:** on the owner PC. The MCP server is a local stdio process started by the agent (Claude Code or Claude Desktop) and calls the API over HTTPS with `MCP_API_TOKEN`. It never touches the database or the bucket.
- **Tools are coarse:** `claim_jobs(limit)` claims up to 10 jobs and returns each with its photo, `submit_result(job_id, result)` validates against the contract and writes it, `release_job(job_id)` returns a job to the queue. An agent drains the queue in a loop of a few calls, not one call per photo.
- **Privacy and cost:** photos leave the server only to the agent the owner chooses to run. Nothing is sent anywhere else. Each photo costs image tokens, so claims are capped and the owner decides when to run a session.
- **Fallback:** no plain model API call in the MVP. If no agent runs, photos wait in the queue.

## Consequences

- Two languages in the repo: Ruby (server) and Rust (phone, and possibly MCP). The contract in `contracts/` is what keeps them in step, so it needs its own tests.
- Photos live in the Garage bucket and item data in the database on the mini-PC. Backups must cover both, and an object count is not a backup: a restore has to be tested before real photos are stored.
- The phone still needs a local outbox for photos taken while the server is unreachable.

## Open items

- Android registration details and the device cap: distribution ticket.
- Updater choice on the mini-PC (for example a systemd timer, Podman auto-update or Watchtower), GHCR package visibility, and how deploy status is surfaced: updater ticket.
- Whether the host stays on all the time, since the object store lives there and photo uploads fail while it is off (the phone keeps them in its outbox).
- Android SDK availability and build time on GitHub-hosted runners: release ticket.
