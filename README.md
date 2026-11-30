# Cable box

Part of the declutter workspace, a set of tools for getting rid of physical clutter. This project helps a family work through inherited household goods: photograph things now, let an AI agent identify them, decide later what to keep, sell, donate, recycle or discard, and label boxes with QR codes.

**Status: early build, running end to end.** The API, the MCP server and the Android app are built and tested, and the server deploy is live and updates itself. A photo from a paired phone becomes an identification job, an agent answers through MCP, and the result comes back to the phone. Plain-HTTP debug builds work for development; release builds need an HTTPS server. Still to verify on a real phone: the launch splash, the themed drop-down sheet and the shared photo menu. The design is in [docs/adr](docs/adr), the next ideas are in [docs/scope-next.md](docs/scope-next.md), and the work is tracked as beads tickets (`bd ready`).

## How it works

1. Tap the camera button and take a photo or pick one from the gallery. The photo is kept in a local outbox until it is uploaded, so nothing is lost without a connection.
2. The server stores the photo and creates an identification job. Tap **Identify now** on an item to have the agent start straight away.
3. An AI agent picks up jobs through an MCP server, looks at the photo and fills in what the item is (any kind of household item, not only cables), with a suggested outcome and a reason.
4. You confirm or correct the result and choose an outcome: keep, sell, donate, recycle or discard, or leave it undecided. The suggestion never acts by itself.
5. Items can be put into boxes. Each box gets a QR code that opens its contents when scanned.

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

These are the app's own screens, rendered from the real UI code against a mocked core with invented sample data and a placeholder drawing. The same screens run on a real phone against a real server. The app opens with a short animated splash, and filter drop-downs open as a themed sheet.

| Items | Filters | Review | Box label |
| --- | --- | --- | --- |
| <img src="docs/design/screens/items-compact/collapsed-360x800-dark.png" width="200" alt="Items list with summary and search"> | <img src="docs/design/screens/items-compact/filters-open-360x800-dark.png" width="200" alt="Items list with the filter panel open"> | <img src="docs/design/screens/review/review-360x800-dark.png" width="200" alt="Item screen with an AI suggestion and the reason"> | <img src="docs/design/screens/box-qr/label-360x800-dark.png" width="200" alt="Printable box label with a QR code"> |

The suggestion never acts by itself: nothing changes until you choose an outcome yourself.

## Repository layout

| Path | Contents |
| --- | --- |
| `apps/cables/` | Tauri 2 Android app |
| `services/api/` | Rails API |
| `services/mcp/` | MCP server over the identification queue |
| `contracts/` | OpenAPI and JSON Schemas shared by all components |
| `deploy/` | Containerfile, compose file and environment examples |
| `docs/adr/` | Architecture decision records |
| `docs/` | Process, release steps, next-scope notes and design material |

## Decisions

- [0001 Platform and stack](docs/adr/0001-platform-and-stack.md): Tauri on Android, data on a server.
- [0002 Server, repo, pipeline and distribution](docs/adr/0002-server-repo-pipeline-distribution.md): Rails API, one repo, contract-first, pull-based deploys, Android distribution.
- [0003 UI approach](docs/adr/0003-ui-approach.md), [0004 Box QR payload](docs/adr/0004-box-qr-payload.md), [0005 Connectivity and offline](docs/adr/0005-connectivity-and-offline.md), [0006 Any item and AI-chosen fields](docs/adr/0006-any-item-and-ai-chosen-fields.md), [0007 Identification webhook](docs/adr/0007-identification-webhook.md).

## Run

- **API:** see [services/api](services/api/README.md). Needs PostgreSQL; `deploy/Containerfile` builds the image.
- **MCP server:** see [services/mcp](services/mcp/README.md). Register it with an agent that can run a local stdio server.
- **App:** `apps/cables` is a Tauri 2 Android app. The screens also run in a desktop browser on a mocked core (`apps/cables/ui/README.md`). To see the splash in a browser, add `?splash` to the address. Releasing the APK is described in [docs/release.md](docs/release.md).
- **Server install:** [deploy/README.md](deploy/README.md).

## Test

CI runs on every pull request: API tests and contract tests (routes and responses against `contracts/openapi.yaml`), MCP tests, UI tests, Rust core tests and an image build. Each project README says how to run its own tests.

## Deploy

Deploys are pull-based: CI publishes an image to GHCR, and an updater timer on the server pulls the promoted image, restarts the API, checks `/health` and rolls back if it does not come up. GitHub never connects to the server. Install and backup steps are in [deploy/README.md](deploy/README.md).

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
