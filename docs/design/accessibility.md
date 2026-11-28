# Accessibility review (decl-blr.59)

This is an incomplete review, not an accessibility sign-off. TalkBack and real-device scanning could not be run. The requested 200% Chrome checks, state screenshots, comprehensive focus and announcement tests, and device Back gesture checks remain outstanding. Existing browser tests cover selected navigation, focus restoration and 48 px button targets at normal text size; they do not establish a pass for every screen or state.

Headless Chrome now checks failed identification in Items, Uploads and Review, including successful and rejected retries in Uploads and Review. Screenshots are in [failed](screens/failed/) at both requested sizes and themes. Simulated camera and detector tests check pairing scanning, a wrong QR and rejecting the confirmation; screenshots of scanning and the wrong QR are in [pairing](screens/pairing/). The confirmation uses a browser-native dialog, which is not included in page screenshots; its screenshot and acceptance through the simulated scanner remain outstanding. These tests do not verify physical camera or QR scanning.

The token test in `apps/cables/ui/dev/contrast.test.mjs` calculates WCAG contrast from the light and explicit dark CSS palettes. It checks text and muted text against canvas, surface and raised colours, status text against its status background, primary text against both accent colours, and control borders and focus rings against the three surfaces. All checked pairs pass (4.5:1 text; 3:1 control and focus). Decorative panel lines are not used as the control border.

| Screen | States | TalkBack, focus and announcements | Touch, contrast and 200% | Back |
| --- | --- | --- | --- | --- |
| Items | Fail: paired server error needs full state verification; local outbox is rendered after a failed inventory request. | Fail: full audit outstanding. | Fail: 200% audit outstanding; token contrast passes. | Fail: device verification outstanding. |
| Item detail and edit | Fail: state and retry audit outstanding. | Fail: full audit outstanding. | Fail: 200% audit outstanding; token contrast passes. | Fail: system history Back can bypass unsaved-edit prompt. |
| Review | Fail: loading and error retry audit outstanding; save errors now give recovery guidance. | Fail: full audit outstanding. | Fail: 200% audit outstanding; token contrast passes. | Fail: system history Back can bypass unsaved-edit prompt. |
| Capture | Fail: state audit outstanding; camera permission purpose is now explained before Take photo. | Fail: announcement audit outstanding. | Fail: 200% audit outstanding; token contrast passes. | Fail: device verification outstanding. |
| Uploads and identification | Fail: state audit outstanding; raw upload errors replaced with retry guidance. | Fail: announcement audit outstanding. | Fail: 200% audit outstanding; token contrast passes. | Fail: device verification outstanding. |
| Boxes | Fail: unavailable state lacks recovery guidance. | Fail: full audit outstanding. | Fail: 200% audit outstanding; token contrast passes. | Fail: device verification outstanding. |
| Create box | Fail: state audit outstanding. | Fail: full audit outstanding. | Fail: 200% audit outstanding; token contrast passes. | Fail: unsaved form and system Back require verification. |
| Box created sheet | Fail: state audit outstanding. | Fail: modal focus and return require verification. | Fail: 200% audit outstanding; token contrast passes. | Fail: device verification outstanding. |
| Box detail | Fail: state audit outstanding. | Fail: full audit outstanding. | Fail: 200% audit outstanding; token contrast passes. | Fail: device verification outstanding. |
| Box QR label | Fail: state audit outstanding. | Fail: full audit outstanding. | Fail: 200% audit outstanding; token contrast passes. | Fail: device verification outstanding. |
| Scan box QR | Fail: state audit outstanding. | Fail: full audit outstanding. | Fail: 200% audit outstanding; token contrast passes. | Fail: device verification outstanding. |
| Pair this phone | Fail: state audit outstanding; pairing errors now provide recovery guidance. | Fail: full audit outstanding. | Fail: 200% audit outstanding; token contrast passes. | Fail: device verification outstanding. |
| Settings | Fail: state audit outstanding. | Fail: full audit outstanding. | Fail: 200% audit outstanding; token contrast passes. | Fail: device verification outstanding. |
| Tab bar and header | Fail: state audit outstanding. | Fail: focus and announcement audit outstanding. | Fail: 200% audit outstanding; token contrast passes. | Fail: device verification outstanding. |

Fails marked outstanding have not yet been fixed or verified. Do not close this ticket on this partial evidence.

## Update: Back and 200% text

- **System Back (verified in headless Chrome, not on a device).** One blocker in `navigation.mjs` now covers the header arrow, the gesture, the hardware key and history. A change in the item editor asks "Discard unsaved changes?"; declining keeps the editor and puts the history entry back so the next Back asks again; no changes means no prompt; the header arrow asks once. Four tests in `dev/back-guard.test.mjs`. The review editor uses the same blocker. Not yet checked: the Create box form and the Box created sheet, and the real Android gesture.
- **200% text (headless Chrome, Items, Review and Capture at 360 x 800).** The first run found a real failure: the tab bar buttons wrapped letter by letter and filled the screen. The tab bar now wraps its buttons onto rows (words stay whole), and the dock is capped at 36% of the screen and scrolls. `dev/text-scale.test.mjs` asserts no sideways scrolling, no buttons off screen, every button at least 48 px, no clipped text, no letter-by-letter wrapping and at least 20% of the screen showing content. Limit still open: at 200% on a 360-px-wide screen the header and dock use most of the height, so only a slice of the content shows at a time; everything is reachable by scrolling. Other screens are not yet tested at 200%. Screenshots are in `screens/states/text200-*.png`.
- Still outstanding: TalkBack and real-device checks, the offline and error screenshots for every screen, and the focus and announcement tests.
