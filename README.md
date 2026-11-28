# Cable box

Part of the declutter workspace, a set of tools for getting rid of physical clutter. This project identifies cables from photos, helps decide which to keep and which to recycle, and labels boxes of cables with QR codes.

**Status: planning.** There is no runnable code yet. The design is recorded in [docs/adr](docs/adr), and the work is tracked as beads tickets (`bd ready`). The Run, Test and Deploy sections below say what is planned and which ticket delivers it.

## How it works (planned)

1. Take a photo of a cable on an Android phone. The photo is kept in a local outbox until it is uploaded, so nothing is lost without a connection.
2. The server stores the photo and creates an identification job.
3. An AI agent picks up jobs through an MCP server, looks at the photo and returns what the cable is, plus a keep or recycle suggestion with a reason.
4. You confirm or correct the result. The suggestion never acts by itself.
5. Cables can be put into boxes. Each box gets a QR code that opens its contents when scanned.

An item can start as a photo alone. Unknown is a valid state for everything except its id.

```mermaid
flowchart LR
    Phone["Android app (Tauri)"] -->|HTTPS, paired device token| API["Rails API + PostgreSQL"]
    API -->|Active Storage, S3 API| Bucket[("S3-compatible bucket")]
    Agent["AI agent"] -->|MCP tools| MCP["MCP server"]
    MCP -->|HTTPS, scoped token| API
    CI["GitHub Actions"] -->|publish image| GHCR[("GHCR")]
    Updater["Updater on the server"] -->|pull promoted image| GHCR
    Updater -->|restart, health check, rollback| API
```

## Repository layout

| Path | Contents |
| --- | --- |
| `apps/cables/` | Tauri 2 Android app |
| `services/api/` | Rails API |
| `services/mcp/` | MCP server over the identification queue |
| `contracts/` | OpenAPI and JSON Schemas shared by all components |
| `deploy/` | Containerfile, compose file and environment examples |
| `docs/adr/` | Architecture decision records |

## Decisions

- [0001 Platform and stack](docs/adr/0001-platform-and-stack.md): Tauri on Android, data on a server.
- [0002 Server, repo, pipeline and distribution](docs/adr/0002-server-repo-pipeline-distribution.md): Rails API, one repo, contract-first, pull-based deploys, Android distribution.
- [0003 UI approach](docs/adr/0003-ui-approach.md), [0004 Box QR payload](docs/adr/0004-box-qr-payload.md), [0005 Connectivity and offline](docs/adr/0005-connectivity-and-offline.md).

## Run

Not implemented yet. Planned: `services/api` runs in a container with PostgreSQL; `apps/cables` runs on a connected Android device through Tauri. Delivered by the capture spike (`decl-blr.23`) and the Rails scaffold (`decl-blr.31`).

## Test

Not implemented yet. Planned: tests per component and contract tests that fail when the server and phone disagree with `contracts/`. Delivered by `decl-blr.30` and the CI ticket (`decl-blr.33`).

## Deploy

Not implemented yet. Planned: a workflow promotes a tested image in GHCR, and an updater on the server pulls it, checks health and rolls back on failure. Delivered by `decl-blr.34` and `decl-blr.38`.

## Tooling

Tool versions are pinned in `mise.toml`. Server development is expected on Linux or WSL; this has not been verified on plain Windows. Copy `.env.example` to `.env` and fill in values; `.env` is never committed.

## Licence

[MIT](LICENSE).

## Working on it

Tickets live in the repo's beads database:

```bash
bd ready              # find available work
bd show <id>          # read a ticket
bd update <id> --claim
bd close <id> --reason "what changed"
```

- Branches: `feat/`, `fix/`, `chore/`, `docs/`.
- Commits: Conventional Commits, with the beads id in the body.
- Close a ticket only with evidence. A commit alone is not acceptance evidence.
- Never commit secrets, real photos or real inventory data.
