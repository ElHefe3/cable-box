# Cables UI

The same static shell runs from `index.html` in Tauri and in the desktop harness. `navigation.mjs` owns the Items and Boxes stacks, overlays, browser history, and scroll and focus restoration. `screens/` holds the inventory routes and temporary capture tools. Shared status UI lives in `components/` and shared styles in `css/`.

## Data adapter

[`api.mjs`](api.mjs) defines the provisional data shapes and the async `CableApi` interface. The browser and Tauri entry points pass an adapter to the same shell. Screens receive that adapter or the data it has loaded. The Tauri implementation calls the four existing commands and rejects inventory and identification operations with `NOT_IMPLEMENTED` until native support exists.

The mock provides item and box reads and edits, identification results keyed by item ID, and the existing outbox simulation. Set an item's `box_id` through `updateItem` to add or move it, or set it to `null` to remove it. Box contents derive from item membership. The box shape includes the stable short code used by the shell and [ADR 0004](../../../docs/adr/0004-box-qr-payload.md). Item status and disposition remain separate from upload state and identification recommendations.

## Run the desktop harness

From the repository root, run this command with the project's installed Node 22.

```sh
mise exec -- node apps/cables/ui/dev/serve.mjs
```

Open [the fixture preview](http://127.0.0.1:4173/dev/fixtures.html) to inspect all six statuses using the shared Cables styles. The preview follows the browser's light or dark colour preference. Choose a fixture from the picker or set `?fixture=...` on either page.

| Fixture | What it starts with |
| --- | --- |
| `all` (default) | Six sample items spanning the states below |
| `queued`, `uploading`, `failed` | One item in the selected upload state |
| `identifying`, `needs_review`, `confirmed` | One uploaded item in the selected item or review state |
| `empty` | An empty outbox and item list |
| `offline` | One queued photo whose uploads fail on each retry |

If Node 22 is already on your PATH, run `node apps/cables/ui/dev/serve.mjs` directly. Set `PORT` to change the default port. The server listens on loopback.

## Try the app shell

Choose **Open Cables app** in the fixture preview or visit [the app entry point](http://127.0.0.1:4173/). Open **Capture**, then pick the included `apps/cables/ui/dev/cable.svg` illustration from the gallery. Open **Settings** from the main header or from the sync indicator’s uploads screen. In **Server URL**, enter `https://example.invalid` and leave the token empty. Return to uploads and choose **Upload now** or **Retry upload**. With the `offline` fixture, the outbox retains failed photos for retry. Use only generated images and invented data.

The harness starts the shell with the fixture-backed adapter. The adapter runs in memory, and reloading resets its records to the fixture. The temporary URL and token fields persist in local storage as they did in the spike, so use placeholders in the harness.

The fixture preview and app shell use the same status chip. The initial `uploading` fixture is a snapshot. Successful mock uploads simulate a claimed identification job. While native inventory is unavailable, the shell shows the local outbox as drafts with their actual upload states. Its sync indicator reports **Connection not checked** until an upload confirms contact with the configured server, and **Offline** when the WebView reports no network.

## Test

```sh
mise exec -- node --test apps/cables/ui/dev/*.test.mjs
```

The tests cover adapter parity, Tauri IPC arguments and unsupported operations, fixture data, capture and retry, and mobile navigation through the installed Chrome. Set `CHROME_PATH` if Chrome is installed outside its default Windows location. Set `CABLES_SCREENSHOTS=adapter` to save the local Items fallback at both mobile sizes and in both themes, or `CABLES_SCREENSHOTS=1` to also regenerate the browser harness tour. See the [Chrome evidence](../../../docs/design/foundation.md).

Fixture preview screenshots are available at [360 × 800 light](../../../docs/design/screens/fixture-preview-360x800-light.png), [360 × 800 dark](../../../docs/design/screens/fixture-preview-360x800-dark.png), [412 × 915 light](../../../docs/design/screens/fixture-preview-412x915-light.png) and [412 × 915 dark](../../../docs/design/screens/fixture-preview-412x915-dark.png).
