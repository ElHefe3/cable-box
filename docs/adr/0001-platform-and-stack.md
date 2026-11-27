# 0001 — Platform and tech stack for the cable app

Status: **Accepted** (Tauri direction chosen by the user; Android is the first target, iOS deferred)
Revised 2026-11-27: the database and photos move to a **server** for now; the phone is a capture client.
Ticket: decl-blr.1
Supersedes: the earlier PWA proposal in this file (rejected, see "Why not a PWA").

## Context

This app is the initial direction for the wider declutter work, kept deliberately narrow to learn what works and what doesn't. It must:
- Take phone photos of cables and keep them as durable local drafts.
- Hand photos to an agentic identification step through a queue (see ticket on the identification interface).
- Help decide keep versus recycle for each cable.
- Generate and scan QR codes for boxes of cables.
- Work offline for capture and browsing.

The owner's stated preferences:
- Prefer a native app over a PWA. The user finds native less buggy for background processes, client-side storage and authentication.
- Avoid heavy React/TypeScript boilerplate.
- Local-first; a server is optional.

## Decision

**Tauri 2 mobile shell with a Rust core.**

- Rust core on the phone: capture, outbox, upload, QR payload logic. No business logic in the UI layer. The server is a Rails app (see ADR 0002), so phone and server share a schema contract rather than Rust types.
- Storage (revised): the database and photo files live on a **server** for now, not on the phone. The phone keeps only a small local outbox of photos not yet uploaded, so nothing is lost when the server is unreachable. Fully offline, multi-device local-first operation is deferred, not rejected.
- UI: a small WebView front end with no heavy framework. Plain HTML/CSS/JS or Svelte are the candidates. The choice is deferred until the capture spike shows how much UI there is.
- Background upload runs in the Rust core on the phone. The identification queue and its MCP server run on the server, next to the database.

## Why not a PWA

The user's experience is that native handles background processing, storage and authentication more reliably. The earlier proposal also assumed React and Vite, which the user has explicitly rejected for this project. On iOS in particular, PWAs suspend background work and cap storage, which fights the queue design.

## Known risks (to validate, not assume)

- Tauri mobile is younger than the desktop version. Camera capture and QR scanning plugin quality is **unverified** and must be proven on a real phone first.
- "Rust everywhere" still needs platform bridge code (Kotlin on Android, Swift on iOS) for some features.
- Android and iOS background execution limits still apply to a native app, so the queue must resume on app open rather than promising instant background processing.
- Build tooling (Android SDK, Xcode for iOS) is heavier than a web build.

## First step

Before any feature work, run one spike: take a photo on a real phone, store it in the local outbox, upload it to a minimal server endpoint, kill the app at any point, and confirm the photo is never lost and appears on the server exactly once. This is the first proof that capture and storage work on a real phone. If camera or storage is awkward in Tauri, we revisit this ADR with evidence.

## Spike result (2026-11-27)

The capture spike ran on a real Android 15 phone (details in `apps/cables/spike/README.md`). Capture through the WebView's `capture` file input works with no camera plugin. The outbox survived a force-stop, a failed upload kept the photo, and a retry after a lost reply stored exactly one copy. Two constraints came out of it: Tauri cannot use its raw-body IPC on Android, so photos travel as base64 in JSON commands, and the WebView needs safe-area padding. The Tauri decision stands.

## Open items

- First target OS: **Android** (decided). iOS is deferred; it needs an Apple developer account and Xcode, and has its own background and local-network limits.
- UI approach inside the WebView — decided after the spike.
- Server stack, hosting, database and authentication — see ADR 0002.
