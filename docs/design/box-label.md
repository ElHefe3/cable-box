# Box label and QR printing

The label serves [MVP stories 8–10](../spec/mvp.md#user-stories). In **Boxes**, open a box, open **QR label**, then choose **Print label**. The label shows the box name and a short ID next to the code, so someone can identify the box in a cupboard or from a photo. The [browser template](box-label.html) uses the invented box **Desk cables** and ID **BOX-7K3M**.

## Label and stock

| Layout | Stock | Output |
| --- | --- | --- |
| [50 × 30 mm sticker](box-label.html?layout=sticker) | A single 50 × 30 mm landscape sticker | One label with 2 mm inset and no trim line |
| [A4 sheet](box-label.html?layout=sheet) | A4 portrait, plain paper or uncut adhesive stock | 24 copies of the same box label in three columns by eight rows, with 4 mm gutters and cut outlines |

The A4 grid occupies 158 × 268 mm with 26 mm side margins and 14.5 mm top and bottom margins. Cut through the centre of each outline. Use a test sheet to check alignment before using precut stock.

Print black on matte white. The 26 × 26 mm QR area sits on the left. On the right, use the saved box name in bold 10 pt type and the ID in bold 9 pt monospace. Let the name wrap to three lines and ellipsise overflow. Use **Box** if there is no usable name. Keep the ID visible on one line. The label carries only the name, ID and box QR, so a change to the contents does not require a reprint.

Open the template in a Chromium browser and select the layout. Use **Print label** to open the print dialog. Choose matching paper, set scale to **100%** or **Actual size**, use **None** for margins if offered, and turn off headers and footers. Use the A4 layout if the printer driver lacks 50 × 30 mm media support. Measure the first test print with a ruler before printing onto adhesive stock.

## QR geometry and scanning

Use the full 26 mm square for the symbol and its quiet zone. Keep four white modules on every side, with no text, cut lines or decoration within that margin. Use the smallest version that fits the eventual payload at error correction level Q, up through version 4. At version 4 the symbol is 33 × 33 modules. Including the eight margin modules, the pitch is 26 ÷ 41 ≈ 0.63 mm per module, the symbol is about 20.9 mm square, and the quiet zone is about 2.54 mm on each side. A 300 dpi printer gives roughly 7.5 dots per module at that pitch, above DENSO WAVE's four-dot recommendation. Use vector output or rasterise directly at print resolution with hard module edges. [DENSO WAVE on quiet zones](https://www.qrcode.com/en/howto/code.html) · [DENSO WAVE on module size](https://www.qrcode.com/en/howto/cell.html) · [DENSO WAVE on versions](https://www.qrcode.com/en/about/version.html)

The layout uses a large module pitch within the 30 mm sticker height to support the arm's-length target of about 50 cm. Print dots describe print quality. Camera focus, lighting, angle and the size of the QR in the camera frame determine whether a phone can read it at that distance. The inline image illustrates version 4 geometry and contains no payload. Validate the chosen payload from `decl-blr.3` on the target Android phone in `decl-blr.56`. If the payload needs a larger version at level Q or misses the scan target, revisit the payload length or label size before approving the print design.

## Short box ID

Use `BOX-XXXX` with four characters from `23456789ABCDEFGHJKMNPQRSTVWXYZ`. This excludes 0, 1, I, L, O and U to reduce transcription errors. Assign a unique code within the inventory, retry on collision, and keep it stable across renames and reprints. Retain retired codes so an old label or photo cannot identify a different box. Keep the code mapped to the box's existing UUID.

For manual entry, trim outer spaces, ignore letter case, and accept the four characters alone or with the `BOX-` prefix. Resolve the full code by exact match in the paired inventory and show the box name before the person uses it. If the connected inventory has no match, show **Box not found** and let the person check the code. If the box has no locally available record while offline, use the same **Box unavailable offline** state as a QR scan. This exact lookup is the fallback for a damaged label. The printed ID carries no access rights. See the [design principles](principles.md#status-and-offline).

## Photos, wear and tears

- Put the sticker on a flat face where the whole code and ID are visible. Avoid corners, lid seams and glossy tape over the code. Take photos square-on with the complete white border and ID in frame. Keep the original image so the module edges survive zooming and recompression.
- Level Q can restore approximately 25% of codewords under suitable conditions. A tear across a finder pattern or missing quiet zone can prevent decoding even when the damaged area looks small. If the code fails, read the ID from the surviving text or a saved photo. [DENSO WAVE on error correction](https://www.qrcode.com/en/about/error_correction.html)
- Print a second copy for the inside of the lid or a separate face when a box is likely to scuff or tear. Reprint from the same box record so the replacement uses the same ID. Use **Boxes → Scan box QR** for an intact code.

## After a box is created

When **Create box** succeeds, a bottom sheet offers to print the label straight away:

- **Content:** the heading **Box created**, the box name, the short ID (for example `BOX-7K3M`) and a small QR preview.
- **Actions:** **Print label now** is the primary action and has initial focus. **Not now** dismisses the sheet. Android Back also dismisses it. Nothing prints until the person taps **Print label now**.
- **Never blocking:** dismissing the sheet leaves the new box in the list. The label stays reachable at any time through the box, then **QR label**. The person can add items first and print later.
- **Offline:** the server assigns the code, so **Create box** needs a connection. While offline the action is disabled with the message **Needs a connection to get the box code**. The app never invents a code. Capture and browsing are unaffected.
- **Printing unavailable:** if the device cannot open a print dialog, **Print label now** becomes **Save label**, which saves or shares the label as a PDF or image so it can be printed elsewhere. Which path applies on Android was tested on a real phone (see below).

## Printing on Android (decl-blr.65)

Tested on a Nothing Phone (1), Android 15, WebView 157, debug build of the app. `window.print` exists in the app WebView and can be called without an error, but it opens **no print dialog**: the screen does not change. So the browser print path used by the template does not work inside the app.

Decision:

- **Print path:** a small Android plugin hands the label to the system print service (`PrintManager` with the WebView print adapter). That gives the system print dialog, including Save as PDF and any installed printer service. It is built in a separate ticket.
- **Until then, and when no print service exists:** the button is **Save label** (PDF or image to the share sheet), as already designed.
- **Always possible:** open the label page in a PC browser and print there. The template does this today.
- **Not verified:** a physical printer, and whether the plugin can print a vector QR at 300 dpi.

## Verification

Chrome 158 print-to-PDF produced one page per layout. The sticker PDF measured 50.12 × 29.97 mm and the A4 PDF measured 209.89 × 297.01 mm with 24 labels and cut outlines. Both renders kept the sample ID readable and the white quiet zone clear. A long-name check confirmed the ID still fit when the name was truncated.

Physical printer alignment and Android scan reliability require a print with the final payload. On both stocks, measure the sticker and QR area, then scan from about 50 cm in ordinary and dim light. Check a close photo on another screen at full resolution, and test a lightly scuffed copy, a torn copy that preserves the ID, and the backup label. For a failed scan, enter the ID and check that it resolves to the original box.
