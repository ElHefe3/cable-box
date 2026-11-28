# Cable box

Part of the declutter workspace, a set of tools for getting rid of physical clutter. This project identifies cables from photos, helps decide which to keep and which to recycle, and labels boxes of cables with QR codes.

**Status: early build.** The server, the MCP server and the phone core run and are tested. A photo uploaded by a paired phone becomes a job, an agent identifies it through MCP and the result comes back, checked end to end against a real API. The Android screens run on a mocked core in a browser and are being connected to the server. Nothing has yet run the full loop on a real phone with a real model. The design is in [docs/adr](docs/adr) and the work is tracked as beads tickets (`bd ready`).

## How it works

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

## Screens

These are the app's own screens, rendered from the real UI code against a mocked core with invented sample data and a placeholder cable drawing. The same screens run on a real phone against a real server (see Status).

| Capture | Review | Box created | Box label |
| --- | --- | --- | --- |
| <img src="docs/design/screens/capture/mixed-360x800-dark.png" width="200" alt="Capture screen with photos waiting, uploaded and failed"> | <img src="docs/design/screens/review/review-360x800-dark.png" width="200" alt="Review screen with an AI suggestion to recycle and the reason"> | <img src="docs/design/screens/boxes/created-360x800-dark.png" width="200" alt="Box created sheet offering to print the label"> | <img src="docs/design/screens/box-qr/label-360x800-dark.png" width="200" alt="Printable box label with a QR code"> |

The suggestion never acts by itself: nothing changes until you tap Keep, Recycle or Leave undecided.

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

- **API:** see [services/api](services/api/README.md). Needs PostgreSQL; `deploy/Containerfile` builds the image.
- **MCP server:** see [services/mcp](services/mcp/README.md). Register it with an agent that can run a local stdio server.
- **App:** `apps/cables` is a Tauri 2 Android app. The screens also run in a desktop browser on a mocked core (`apps/cables/ui/README.md`).

## Test

CI runs on every pull request: API tests and contract tests (routes and responses against `contracts/openapi.yaml`), MCP tests, UI tests, Rust core tests and an image build. Each project README says how to run its own tests.

## Deploy

The promotion workflow (`.github/workflows/deploy.yml`) and `deploy/compose.yaml` are written but not yet run. The server-side updater is still to come (`decl-blr.38`).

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
