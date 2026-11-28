# 0004 — Box QR payload

Status: **Accepted** on 2026-11-27 under the owner's standing instruction to proceed autonomously on the MVP.
Ticket: decl-blr.3

## Context

Each box gets a QR label (MVP stories 9 and 10). The label design ([box-label.md](../design/box-label.md)) uses a short human-readable box code, `BOX-XXXX`, and a QR symbol of at most version 4 at error correction level Q, which holds about 46 bytes. The code must still work if the server moves, must carry no secrets, and must scan the same way a manual entry resolves.

## Options considered

1. **The code alone** (`BOX-7K3M`). Smallest, but any other QR with similar text would be misread as a box, and there is no room to evolve the format.
2. **A versioned URI with the code** (`cables://box/BOX-7K3M`). Slightly longer, self-describing, easy to evolve.
3. **A web URL** (`https://host/boxes/...`). Opens in any camera app, but needs a public or stable address, which this private deployment does not have, and it would tie labels to one host.
4. **A snapshot of the contents inside the code.** Works offline and without the app, but a QR with real contents is far larger than the label can hold, and it goes stale the moment a box changes.

## Decision

Option 2. The payload is the URI `cables://box/<CODE>`, for example `cables://box/BOX-7K3M`.

- The scheme and host identify it as a cable box code, so the scanner can reject unrelated QR codes with a clear message.
- The code is the only data. It contains no server address, token or personal data, so printed labels stay valid if the server moves and reveal nothing if photographed. The code grants no access: resolving it needs a paired phone.
- The scanner parses leniently: ignore case, trim spaces, accept the `BOX-` prefix or the bare four characters, and ignore unknown query parameters so future versions can add them.
- Manual entry of the same code takes the same lookup path as a scan.
- A future change to the format uses a new path or a `v` parameter. Labels already printed stay readable.
- Length is about 21 bytes, well inside the 46-byte limit at version 4, level Q.

## Consequences

- One encoder function and one parser function in the app, tested with round-trip, malformed, wrong-scheme and wrong-case inputs. The UI and label ticket build on those.
- A phone camera app that is not this app will show the text of the URI but cannot open it. That is acceptable for a private tool.
- Scan reliability from arm's length still needs a real print on the target phone, recorded in decl-blr.56.

## Scanning in the app (decl-blr.57 spike)

Tested on a real phone (Android 15, WebView 157, debug build). Scanning needs no plugin:

- `BarcodeDetector` exists in the app WebView and lists `qr_code` among its formats.
- `getUserMedia` is refused until the manifest declares `android.permission.CAMERA`. With it declared, the WebView shows the normal system prompt ("While using the app", "Only this time", "Don't allow") on first use, and returns a stream once allowed.
- So the scanner is `getUserMedia` plus `BarcodeDetector`, with a clear message for a denied permission. A JavaScript decoder is only needed as a fallback if a device lacks `BarcodeDetector`; none was needed here.
- Not verified: decoding a real printed label, and scan reliability from arm's length (still a decl-blr.56 check).
