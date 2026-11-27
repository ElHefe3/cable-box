# Keep or recycle review

This design serves [MVP stories 5–7](../spec/mvp.md#user-stories) and follows the [design principles](principles.md). Open [the wireframes](screens/keep-recycle.html) to walk through an invented USB-C result. The scenario links below the phone open the other states.

## What the person sees

Open **Review cable** from the item's row in **Items**. Show the connection in the header. Start with the photo, the item's name, **Needs review** and a separate **Disposition** field showing the last saved **Undecided**, **Keep** or **Recycle**. Offer **View photo** for closer inspection of the connectors and any damage. Back closes the photo first, then returns to the review or the original item list position as appropriate.

Show **Suggested: keep** or **Suggested: recycle** with the AI's reason immediately below. In the example, “The outer jacket appears split near one connector” points to something the person can check. Describe visible evidence and uncertainty. If the result recommends a disposition without a usable reason, show **No suggestion** and **No reason was provided**. Keep the manual choices available.

Under **AI identification**, show cable type, connectors, visible length, likely standard and condition notes. Use **Unknown** for missing facts. Label confidence **AI identification confidence** so it applies to the identity estimate. Use **Low** below 0.50, **Moderate** from 0.50 to below 0.80, **High** from 0.80 through 1, and **Not provided** for an unavailable score. These are provisional display bands for the brief's score, with no claim of calibration. Present them as plain text. A high label leaves the same review actions available.

| Result | What changes in the review |
| --- | --- |
| [Identified, with a suggestion](screens/keep-recycle.html#review-main) | Show the suggestion, evidence and identification. A partial identification can still support a reason based on visible condition. |
| [Needs human input](screens/keep-recycle.html#review-human) | Show **Needs review** and **Check the other connector**, with the specific reason for asking. When the job is `needs-human` or the result flags human input, show any partial identification and withhold a keep or recycle suggestion. Offer **Edit details** and the manual disposition choices. If the request gives no specifics, use **Check the cable and add any details you know**. |
| [Unknown result](screens/keep-recycle.html#review-unknown) | A completed job with no usable identity gets **Unknown cable**, **The AI couldn’t identify this cable** and **No suggestion**. Show **Unknown** for absent facts. Offer **Enter details**, manual Keep or Recycle, and **Leave undecided** for an undecided item. A cable can remain unknown after review. |

A queued, claimed or failed job keeps its own processing status from the principles. Apply the unknown-result treatment to a completed result, with a separate recovery path for a failed job.

## Actions

Only an explicit tap by the person on a disposition action or **Undo** can change disposition. The AI suggestion never changes it. Viewing a result, receiving or retrying a job, editing identification, and rejecting the suggestion all preserve the saved disposition. Accessible activation of the same controls has the same effect as a tap.

- **Accept.** Tap **Keep** or **Recycle** to save the named disposition and mark the item **Reviewed**. A choice that matches the suggestion accepts it. The other choice overrides it in the same tap. In either case, the review can record the identification as shown, with unknown fields left empty and manual corrections retained.
- **Edit.** **Edit details** or **Enter details** opens an editor for the identification and notes. **Save details** returns to the review with the saved facts and the same disposition and review status. Label the saved facts **Your identification**. Retain the AI result as reference. If the person corrects an identification or condition detail used by the suggestion, suppress the stale suggestion and show **Details changed. Choose a disposition**. Back or Cancel prompts only when there are unsaved changes.
- **Reject.** **Reject suggestion** marks the item **Reviewed** and preserves its current disposition. For an undecided item, the confirmation reads **Suggestion rejected. Disposition is still undecided.** The alternative **Leave undecided** in the no-suggestion case acknowledges review and leaves the item **Undecided**. If it already has a decision, use **Finish review** to acknowledge the result and preserve that decision. Back leaves the review pending.

Keep **Keep** and **Recycle** in a fixed order and use the same neutral button treatment, regardless of the suggestion. Give reject or leave undecided a visible control in the same lower area. Put the photo and the reason above the decision controls in reading order. Use no preselected choice, default action, highlighted recommendation button or automatic advance. Keep review actions above the persistent Items / Capture / Boxes navigation, with 48 × 48 CSS px targets and room for wrapping. Let the content scroll clear of the dock at larger text sizes.

## Save and Undo

- On tap, show **Saving decision…**, lock repeat submissions, and keep showing the saved disposition until the server confirms. On success, show **Reviewed**, the saved disposition, and an announcement such as **Marked for recycling** next to **Undo** in the lower dock. Keep the person on the item.
- **Undo** reverses the latest acknowledged review action for this item in the current visit. Restore the exact prior disposition and review status, including an earlier **Keep** or **Recycle**. Undo for rejection or leaving undecided restores the previous review status. Keep separately saved details, photos and box membership. Announce **Decision undone** after confirmation and return focus to the review heading.
- Keep Undo on screen without a short timer. Leaving the detail or completing a later review action ends that Undo opportunity. On a later visit, the item still offers a way to change its disposition. If the item has changed since this action, refresh and tell the person **Item changed. Review the latest version** before offering another decision. An old Undo must never overwrite a later decision.
- For a save or Undo failure, retain the last confirmed state and offer a retry. If the outcome is uncertain, check the server state before retrying. When offline, show the last successful fetch time and **Connect to save changes**. Allow browsing and editing a draft in the open screen. Keep decision and Undo writes unavailable until reconnected, then require an explicit action. An offline photo in the outbox can still be captured and viewed.

## Wireframes and review checks

| Walkthrough | What to check |
| --- | --- |
| [Recycle suggestion](screens/keep-recycle.html#review-main) → Recycle → Undo | Initial disposition is Undecided. The confirmed result is Recycle. Undo returns to Needs review and Undecided. |
| [Keep suggestion](screens/keep-recycle.html#review-keep) → Keep or Recycle | Keep accepts and Recycle overrides. Button order and prominence stay the same as the recycle suggestion. |
| [Reject a suggestion on an already kept cable](screens/keep-recycle.html#review-prior) → Reject suggestion → Undo | Rejection preserves Keep. Undo restores Needs review with Keep. |
| [Edit](screens/keep-recycle.html#review-edit) → Save details | Corrected facts are identified as the person's, the suggestion is withdrawn, and the disposition is still Undecided. |
| [Needs human input](screens/keep-recycle.html#review-human) and [Unknown](screens/keep-recycle.html#review-unknown) | The first shows a specific check and partial evidence. The second allows review of a cable without identification. Both allow a manual decision. |
| [Offline](screens/keep-recycle.html#review-offline) | Cached evidence and last-updated time are visible. Saving is unavailable. |

The HTML uses linked example states and the existing generated cable illustration. The editor route depicts a sample correction. [360 × 800 light](screens/keep-recycle-360-light.png), [360 × 800 dark](screens/keep-recycle-360-dark.png), [412 × 915 light](screens/keep-recycle-412-light.png) and [412 × 915 dark](screens/keep-recycle-412-dark.png) show the initial review. Server acknowledgement, sync, and Android Back and accessibility behavior require checks in the implemented app.
