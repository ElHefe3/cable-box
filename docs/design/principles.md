# Design principles and interaction rules

Basis for the mobile screens. See the [design brief](README.md) and [MVP stories](../spec/mvp.md).

## Navigation and back

- Open on **Items**. Use two persistent bottom tabs, **Items** and **Boxes**, with an always-visible **Capture** action between them. Keep each tab's stack and list position when switching. Review starts from an item's row. Scan a box QR from **Boxes**, with the result opening a box detail in that stack. Put **Settings** in the app header for occasional tasks such as pairing.
- Open capture over the current screen. In the camera, **Take photo** takes the place of **Capture**. Once the photo is durably saved on the phone, briefly show **Saved on this phone** and leave the camera ready for the next shot. If saving fails, keep the shot available for retry where possible and show **Couldn't save photo** with a recovery action.
- Use the same order for Android Back and the visible Back or Close control. Dismiss the top sheet, scanner or camera first. Then pop a detail screen to its parent, restoring scroll and selection. At the **Boxes** root, return to **Items**. At the **Items** root, let Android handle Back. Prompt to discard or continue editing only when leaving unsaved manual edits. Photos already saved to the outbox survive leaving capture.

Two destinations keep browsing predictable, and capture can interrupt sorting without losing the user's place.

## One-handed reach

- Put the shutter, primary action and **Undo** in the lower third, above Android's gesture inset. Keep the shutter centred for either hand. Place decision actions in the same lower area with space between targets. Use the upper area for titles, status and occasional controls.
- Give all touch targets at least 48 × 48 CSS px. Let labels wrap at larger system text sizes. If an action bar no longer fits, stack its buttons and let the content scroll clear of it. Keep text and icons legible in both themes.

Repeated actions stay in thumb reach, and controls remain usable when the user enlarges text.

## Copy

Use short sentence-case labels and name the action, such as **Take photo**, **Retry upload** and **Move to box**. For an error, specify what failed and offer the next available step. Show an agent's proposal as **Suggested: recycle**, with the reason below it. Use **Recycle** for the user's action and **Recycle** in the separate disposition field once confirmed. After a disposition change, show a message such as **Marked for recycling** with **Undo**.

Naming the action and its result helps the user scan quickly and tell a suggestion from a decision they made.

## Status and offline

- Keep a compact sync indicator in the app header across lists, details and settings. Repeat it in camera and scanner overlays. Show **Connected**, **Offline** or **Server unavailable**, plus an upload count when there is pending work. The indicator opens upload details with failed entries and **Retry upload** when available. **Connected** requires a successful server check. On initial load use **Checking connection** until the connection is known.
- Use the same status text in item rows and details wherever an item appears, including box contents. Pair text with an icon and use colour as a secondary cue. Keep disposition as a separate label so **Keep**, **Recycle** and **Undecided** can coexist with processing states.

| Evidence | Item status |
| --- | --- |
| Saved in the phone outbox | Waiting to upload |
| Transfer in progress | Uploading |
| Upload failed | Upload failed |
| Server confirmed upload, job status pending | Uploaded |
| Job queued | Waiting for identification |
| Job claimed | Identifying |
| Result ready for review or job needs human input | Needs review |
| Identification failed | Identification failed |
| User review recorded by the server | Reviewed |

Keep capture and local browsing available through a connection loss. Show available server-backed records with **Last updated** and the time of the last successful fetch. If a box opened by QR has no locally available data, show **Box unavailable offline** and offer **Try again** once connected. Use an empty state only when the available data confirms the collection is empty. For actions that require the server, show **Connect to save changes** and retain in-progress edits while the screen is open.

The connection indicator tells the user whether the phone can reach the server, while each item status tells them which step has actually happened.

## Unknown and draft items

Show photo-only items in the same list as other items, newest first by default. Use the photo thumbnail and **Unknown cable** as the fallback title. Pair a **Draft** label with the relevant processing status while the item is in draft. Switch to **Needs review** when an identification result or request for human input arrives. On the detail screen show **Unknown** for missing cable type, connectors or other identification facts and **No box** when unassigned. A reviewed cable can still say **Unknown cable**. Keep manual editing available, and leave disposition **Undecided** until the user makes a choice.

This gives every saved photo a place immediately and lets the user decide what to do with a cable even when its identity remains uncertain.
