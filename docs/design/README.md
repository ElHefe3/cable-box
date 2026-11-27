# Design and frontend brief

For anyone, human or agent, working on tickets labelled `design` or `frontend`. Read this, then `AGENTS.md` and the ADRs in `docs/adr/`.

## The product

The Cables app helps one person decide which cables to keep and which to recycle. They photograph cables on an Android phone. An AI agent identifies each one through a job queue and suggests keep or recycle with a reason. The person confirms. Cables can be grouped into boxes, and each box has a QR code that opens its contents.

## Who uses it, and where

- One person, standing in a cupboard or garage, often in poor light, one hand on the phone, with many cables to get through. Capturing dozens of photos in a row must be fast.
- Android phone, portrait, inside the Tauri WebView (Chromium based). Design for 360 to 412 CSS pixels wide. There is no hover. The system back gesture must work.

## Principles

1. **Capture first, understand later.** A photo alone is a valid item. Unknown is a valid state for everything except the id.
2. **Never act for the user.** The AI suggests; only a tap by the person changes an item's disposition. Changes can be undone.
3. **Fast repeated capture.** Capture is one tap from anywhere and ready for the next photo straight after.
4. **Honest status.** Show what is really true: queued, uploading, identifying, needs review, failed. Never imply success before the server confirmed.
5. **Works offline.** Capture and browsing work without a connection, and the sync state is always visible.
6. **Readable in bad conditions.** Touch targets at least 48 px, strong contrast, light and dark themes, respects the system font size.

## Vocabulary

- **Item**: one thing photographed. **Disposition**: `undecided`, `keep` or `recycle`. Separate from identification.
- **Identification**: a job plus its result. Job status: `queued`, `claimed`, `done`, `failed`, `needs-human`.
- **Outbox**: photos on the phone not yet confirmed by the server. State: `queued`, `failed`, `uploaded`.
- **Box**: an optional container of items with a label and a QR code.
- **Pairing**: linking a phone to the server by scanning a one-time QR code.

## Technical constraints

- `apps/cables/ui/` is plain HTML, CSS and JavaScript. The current files are a throwaway spike UI. No React and no heavy TypeScript tooling. A ticket decides between plain web components and Svelte; do not assume.
- The UI must run from static files in the WebView. Tooling targets Node 22. Keep dependencies few and pinned.
- Existing Rust commands, called through `window.__TAURI__.core.invoke`: `app_info`, `save_photo` (`name`, `contentType` and `dataBase64`: Tauri cannot send raw request bodies on Android, so photos travel as base64 text), `list_outbox`, `flush_outbox` (`baseUrl`, `token`). Everything else (items, jobs, boxes, pairing) does not exist yet. The UI talks to a small adapter with a mock implementation. Do not edit Rust, server or `contracts/`; ask for a new ticket instead.

## Provisional data shapes

These will be replaced by `contracts/` when it exists. Keep them in one adapter file so the change is local.

```json
Item {
  "id": "uuid", "photos": [{ "id": "uuid", "url": "string" }],
  "name": "string?", "notes": "string?", "cable_type": "string?",
  "status": "draft | identifying | needs_review | confirmed",
  "disposition": "undecided | keep | recycle",
  "box_id": "uuid?", "created_at": "iso8601"
}
IdentificationResult {
  "job_id": "uuid", "status": "queued | claimed | done | failed | needs-human",
  "cable_type": "string?", "connectors": ["string"], "length": "string?",
  "standard": "string?", "condition_notes": "string?",
  "recommendation": "keep | recycle | undecided", "reason": "string?",
  "confidence": "0..1?", "needs_human": "boolean?"
}
Box { "id": "uuid", "label": "string", "description": "string?", "item_ids": ["uuid"], "created_at": "iso8601" }
```

## Where things go

- Design documents, wireframes and screenshots: `docs/design/`.
- Implementation: `apps/cables/ui/`.

## Rules

- The repo is public. Use generated placeholder images and invented sample data only. Never real photos, real names, hostnames, addresses or credentials.
- Stay inside the paths named in your ticket. Do not commit or push unless asked.
- Close a ticket only with evidence that its acceptance criteria hold, and say what you could not verify.

## Evidence for finished screens

Screenshots of the screen at 360x800 and 412x915, in light and dark, with placeholder data, saved under `docs/design/screens/`.
