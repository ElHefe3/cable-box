# MVP spec: cable box

## Problem

The owner has many cables and does not know which to keep and which to recycle. Sorting them by hand is slow and boring. They want to photograph each cable, have an AI agent say what it is and suggest keep or recycle, decide quickly, and put the keepers in labelled boxes whose contents can be found again by scanning a QR code.

## User stories

Capture and upload

1. As the owner, I take a photo of a cable with one tap and am ready for the next one straight away, so I can get through a pile fast.
2. As the owner, photos I take without a connection are kept safely and uploaded later, without loss or duplicates.
3. As the owner, I can see the true state of each photo: waiting, uploading, identifying, needs review or failed.

Identification

4. As the owner, each photo is identified by an AI agent without me waiting. If the agent is not running, photos wait in the queue.
5. As the owner, I see what the cable is (type, connectors, visible length, likely standard) and how confident the agent is.
6. As the owner, I see a keep or recycle suggestion with a reason. I confirm, edit or reject it. Nothing changes until I tap, and I can undo.
7. As the owner, when the agent cannot tell, it says so and I can fill in the details myself.

Boxes and QR codes

8. As the owner, I can put cables into boxes, optionally, and give each box a label.
9. As the owner, I can print a QR label for a box.
10. As the owner, I can scan a box's QR code to see what is inside.
11. As the owner, I can move an item between boxes or take it out of one.

Operations and trust

12. As the owner, I pair my phone with my own server once, and I can revoke a phone that is lost.
13. As the owner, my photos and data stay on my own server and are not publicly reachable.
14. As the owner, an agent such as Claude or GPT can work through the queue using MCP tools, many jobs per session.
15. As the owner, a new version of the server is deployed from GitHub without opening my home network to the internet.

## Primary user flow

1. **Capture.** Tap Capture and take photos one after another. Each photo is saved to the phone's outbox at once and appears in Items as a draft (stories 1 and 2).
2. **Upload.** When the server is reachable the photos upload, and each one becomes an identification job (story 3).
3. **Identify.** An agent claims the job through the MCP server and returns what the cable is, a confidence, and a keep or recycle suggestion with a reason (stories 4 to 7).
4. **Review.** The item moves to Needs review. The person taps Keep, Recycle or Leave undecided. Nothing changes until they tap (story 6).
5. **Sort into boxes.** Cables worth keeping can go into a box, which is optional. The person picks an existing box or creates one (stories 8 and 11).
6. **Label the box.** A box gets its code when it is created (see below). The app offers to print straight after the box is created, or the person opens the box later, chooses QR label and prints it (story 9).
7. **Find it later.** Boxes, then Scan box QR, opens the box and its contents. If the label is damaged the person types the code instead (story 10).

### When the box QR exists

- **The code is created with the box.** The server assigns a short code such as `BOX-7K3M` when the box is created. It is unique, never changes, and is never reused ([ADR 0004](../adr/0004-box-qr-payload.md)).
- **The QR image is not stored.** The app draws it on demand from the code (`cables://box/<CODE>`) whenever the person opens a box and chooses QR label. It is a pure function of the code, so reprinting always gives an identical result.
- **It does not depend on the contents.** The QR holds only the code. The contents are looked up when the label is scanned, so the label stays correct as cables are added or removed.
- **So it can be printed before the box is filled.** The person can create a box, print its label, stick it on, and fill the box afterwards.
- **The app offers to print straight after a box is created.** A sheet shows the new box name and code with **Print label now** (primary) and **Not now**. It never blocks anything, and the label can be printed any time from the box.
- **Creating a box needs a connection.** The server assigns the code, so offline the **Create box** action explains this and creates nothing. The app never invents a code.
- **Printing from the phone is unverified.** Whether the Android WebView can open the system print dialog is not known; a ticket decides the print path, with saving the label as a PDF or image as the fallback.

## Out of scope for the MVP

iOS, other kinds of items, search across boxes, bulk upload, several people sharing a collection, selling items, offline-first sync between devices.

## Test seams

Where behaviour is tested, through public interfaces:

| Seam | What is tested | Boundary mocked |
| --- | --- | --- |
| Phone outbox and uploader (Rust) | Stories 1 to 3: durable save, crash recovery, retry, exactly-once upload | The network |
| Server API (Rails) | Stories 2, 3, 12 and 13: idempotent upload, job creation, auth, health | The object store, in unit tests |
| Contract (`contracts/`) | Server and phone agree on every message and on the identification result | None |
| Job queue claim logic | Story 4 and 14: two agents never take the same job; failed jobs can be retried | None |
| MCP server | Story 14: tools list, fetch and submit work against the API | The model, which is replaced by a scripted agent |
| Frontend against the mocked core | Stories 1 to 11: screens and flows in a desktop browser | The Rust core |
| End to end on a real phone | The tracer bullet and the on-device checks | None |

## First slice

The tracer bullet: a photo taken on the phone is uploaded to the server, becomes a job, an agent submits a result through MCP, and the result appears on the phone. It serves stories 1 to 6 and 14 in their thinnest form.
