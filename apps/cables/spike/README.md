# Capture spike (decl-blr.23)

Throwaway test of three things on a real Android phone:

1. Can a Tauri Android app take a photo (system camera, gallery, and `getUserMedia`)?
2. Does a photo survive killing the app, because it sits in a local outbox?
3. Does an upload happen exactly once, even when a reply is lost and the app retries?

`stub-server.py` stands in for the Rails API (decl-blr.28). It is debug only: plain HTTP, a random dev token, files in a folder. Do not expose it beyond your own network.

## Verified without a phone

- `cargo test` in `src-tauri`: outbox durability, crash recovery and upload behaviour (success, hash mismatch, server error, unreachable server).
- `python stub-server.py --selftest`: one stored copy after two uploads, bad token and bad hash rejected, a retry after a lost response still stores one copy.

## Run on a phone

Prerequisites: Android SDK with an NDK, JDK 17, Rust with the Android targets, Node 22 (see `mise.toml`). Set `ANDROID_HOME`, `NDK_HOME` and `JAVA_HOME`. If your default Rust toolchain is not MSVC on Windows, select an MSVC toolchain with `RUSTUP_TOOLCHAIN`.

1. Enable Developer options and USB debugging on the phone, connect it, accept the prompt, and check that `adb devices` lists it.
2. Start the receiver on your computer and note the dev token it prints. To test the lost-reply case, add `--lose-first-response`:
   ```
   python spike/stub-server.py --lose-first-response
   ```
3. Phone and computer must be on the same network. Find the computer's LAN address.
4. From `apps/cables`: `npx tauri android dev` (debug builds allow plain HTTP; release builds do not).
5. In the app, enter `http://<computer-address>:8787` and the dev token.

## Checklist (record results on decl-blr.23)

| # | Test | Pass when |
| --- | --- | --- |
| A | Tap **Take photo** | The system camera opens, and after taking a photo it appears in the outbox as `queued` |
| B | Tap **Pick from gallery** | A chosen photo appears in the outbox |
| C | Tap **Try getUserMedia** | Result is logged. Failure is expected until a camera permission is declared; note the exact error |
| D | Take a photo, force-stop the app, reopen | The photo is still in the outbox |
| E | Stop the receiver, tap **Upload now** | Item shows `failed` with an error and stays in the outbox |
| F | Start the receiver, tap **Upload now** | Item becomes `uploaded`; the receiver logs `stored` once |
| G | Start the receiver with `--lose-first-response`, take a photo, tap **Upload now** twice | First attempt fails, second succeeds; the receiver logs `stored` then `duplicate`, and the folder holds one file |
| H | Reboot the phone with a queued photo | The photo is still there |

Also record: phone model, Android version, and the data directory printed in the Diagnostics log.

## If capture does not work

If A fails, the WebView may not support the file input `capture` attribute. The next options are a getUserMedia preview (which needs the camera permission declared in the Android manifest and runtime permission handling) or a camera plugin. Note that declaring the camera permission without granting it can make the system-camera intent fail on some Android versions, so test A before adding it.

## Results (2026-11-27)

Device: Nothing Phone (1), Android 15, WebView Chrome 157. Debug build, receiver on the PC reached over `adb reverse`.

| # | Test | Result |
| --- | --- | --- |
| A | Take photo | Pass. The WebView `capture` file input opens the system camera app, and the confirmed JPEG returns to the page. No camera plugin is needed for this path. |
| B | Pick from gallery | Not run (it would open personal photos). Same file-input code path as A. |
| C | `getUserMedia` | `NotAllowedError: Permission denied`. Expected: no camera permission is declared. Not needed for capture; a live QR scanner will need it (see decl-blr.57). |
| D | Force-stop and reopen | Pass. The queued photo was still in the outbox. |
| E | Upload with the receiver stopped | Pass. The item shows `failed` with the error, the attempt is counted, and the photo stays queued. |
| F | Upload with the receiver running | Pass. Stored once; the 8 MB file arrived as exactly 8,388,608 bytes. |
| G | Reply lost after the server stored the file | Pass. The first attempt failed, the retry was recognised as a duplicate, and the receiver held one file. |
| H | Reboot with a queued photo | Not run. Photos are fsynced to app storage before the app is told they are saved, so survival is expected, but it is unverified. |

## Findings

- **No raw IPC on Android.** Tauri cannot use its raw-body channel on Android because the WebView cannot read request bodies, so commands travel as JSON through `postMessage`. Photos are sent as base64 text. Saving an 8 MB file took about 2.3 seconds; a typical phone photo is smaller. For very large photos, downscale before saving or send in chunks.
- **Safe area.** The WebView draws edge to edge on Android 15, so content sat under the status bar. `env(safe-area-inset-top)` works and fixes it.
- **Cleartext.** Debug builds allow plain HTTP; release builds do not, so release needs HTTPS.
- **Photo size.** The system camera returned small files for a dark scene (185 to 399 KB). Real photos will be larger.
