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

## Uploads and identification

The sync indicator opens a combined list of local outbox photos and available inventory items. Pending local records take precedence over identification state until upload is confirmed. Retry uses the existing whole-outbox flush; the native command does not expose per-photo progress, so the screen reports an overall upload in progress without inventing individual transfer states. Fixture snapshots can show individual transfers. Offline the screen explains that photos stay on the phone and identification updates pause. The native adapter cannot yet fetch server inventory or jobs, and local outbox records do not expose photo URLs.

Browser evidence with invented fixtures: [360 light](../../../docs/design/screens/outbox/uploads-360x800-light.png), [360 dark](../../../docs/design/screens/outbox/uploads-360x800-dark.png), [412 light](../../../docs/design/screens/outbox/uploads-412x915-light.png), [412 dark](../../../docs/design/screens/outbox/uploads-412x915-dark.png); the same folder contains offline views. Set `CABLES_SCREENSHOTS=outbox` when running the browser test to regenerate them.

## Review fixtures

Open the review row with `?fixture=review_keep`, `review_prior`, `review_human`, `review_unknown`, `review_no_reason`, or `review_offline` to exercise invented scenarios. Changes are held by the in-memory adapter. The user-entered identification is provisional until the real item and identification contracts exist. Run the browser test with `CABLES_SCREENSHOTS=review` to regenerate review, editor and photo screenshots in `docs/design/screens/review/`.

## Boxes

The mock-backed Boxes tab supports creating a named box, adding an item, moving it between boxes, and removing it from a box. Item details also offers the box chooser; unassigned items show **No box**. Writes require a confirmed connection. The post-create sheet offers to open the label screen or dismiss it, and Back dismisses the sheet. The sheet previews the box QR, and the label screen offers a 50 ? 30 mm sticker or an A4 sheet of 24 vector SVG labels. Print uses the adapter; the mock reports success, while the native adapter falls back to downloading SVG until the Android print bridge is implemented. Test Android download and sharing on the device.

Set `CABLES_SCREENSHOTS=boxes` when running `dev/boxes-browser.test.mjs` to regenerate the [box screen evidence](../../../docs/design/screens/boxes/) at both mobile sizes and in both themes. The browser fixture uses an in-memory mock; real server and Android printing are not implemented here.

The QR encoder is original project code in `qr.mjs`, under the repository MIT licence, with no third-party dependency; it implements byte mode at level Q for versions 1?4. Tests independently read the format and data and check Reed?Solomon parity. Camera scanning uses `getUserMedia` and `BarcodeDetector`, with manual entry when unavailable. Set `CABLES_SCREENSHOTS=box-qr` to regenerate the label and scanner views. Physical printing, Android saving and real-label scanning require device verification.

## Capture

Capture uses the Android file picker with `capture="environment"`; gallery selection accepts multiple images. Each saved photo appears in the session strip, while the outbox remains the durable source of upload status. Paired, online saves schedule a whole-outbox upload; the native interface reports batch progress rather than per-photo transfer progress. Images over 12 MB are saved unchanged with a warning. Set `CABLES_SCREENSHOTS=capture` when running `dev/shell.test.mjs` to regenerate the capture evidence with invented fixtures. The system camera and cancellation behaviour still require verification on Android.
