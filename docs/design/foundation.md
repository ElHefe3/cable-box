# Frontend foundation

The app opens on Items. Items and Boxes each retain their open detail and list position while the other tab is active. Capture and scanner open over the current route. On-screen Back and the WebView’s history traversal dismiss the top overlay or detail first. Back at the Boxes root returns to Items. The Items root leaves Back to the host.

The shell provides these routes for the screen tickets to extend.

| Flow | Routes |
| --- | --- |
| Capture and upload | Items, Capture, Uploads and identification |
| Review and edit | Review cable, Item details, Cable details, Cable photo |
| Organize boxes | Boxes, Create box, Box details, Manage box items, Add items, Move to box, Remove from box |
| Find and label boxes | Scan box QR, Box QR label, Print preview |
| Pair a device | Settings, Pair this phone |

The capture spike’s gallery and camera entry points, the camera probe, durable save through the core, outbox refresh and upload controls, and temporary settings are wired into the shell. Review decisions, inventory changes, manual edits, pairing, and QR scanning and printing have route slots for their screen tickets. The QR route follows the scope of [ADR 0004](../adr/0004-box-qr-payload.md).

The [screenshots](screens/foundation/) show every route at 360 × 800 and 412 × 915 in light and dark using the browser harness and invented fixtures. The filenames use the route name, viewport, and theme. The [UI README](../../apps/cables/ui/README.md) gives the command to regenerate them.

The Chrome suite tested gallery save, upload and offline retry, tab stack preservation, scroll and focus restoration, overlay dismissal, and Back from Boxes. It checked touch targets and viewport overflow across the 76 screenshots. A Windows WebView2 158.0.4370.45 smoke test opened the same shell with the mocked core and used the host’s `GoBack()` to close Capture and return from Boxes to Items. At Items, the host reported no back entry. The static assets also built into the Windows Tauri binary offline.

The Android WebView, system gesture, physical camera, durable outbox across an app kill and real server upload still need device verification. The desktop build was verified at build time.

## Data adapter evidence

The Chrome suite also opens the production entry point with a mocked Tauri core. It verifies newest-first local drafts with **Uploaded** and **Waiting to upload** states, one pending upload in the sync indicator, and unavailable box inventory. The test uses invented outbox records. The native fallback is shown at [360 × 800 light](screens/adapter/local-items-360x800-light.png), [360 × 800 dark](screens/adapter/local-items-360x800-dark.png), [412 × 915 light](screens/adapter/local-items-412x915-light.png) and [412 × 915 dark](screens/adapter/local-items-412x915-dark.png).

## App icon

The app icon uses a bold coiled cable and plug in deep green on the light canvas colour. The [SVG and PNG sources](../../apps/cables/src-tauri/icons/source/) include a transparent foreground sized for Android adaptive icons; the [preview](screens/app-icon/preview.png) shows the mark at common sizes on light and dark backgrounds.
