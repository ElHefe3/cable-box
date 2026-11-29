# Cable box: UI and UX research

Research date: 29 November 2026. Scope: one owner, one Android phone, household objects, a home server, and intermittent connectivity.

## Executive assessment and method

The highest-value redesign is a fast capture-to-review loop that preserves the photo, distinguishes an AI guess from an owner's decision, and makes correction cheaper than starting again. The widened item scope makes the current cable-specific result contract the principal constraint: a book, remote and cable cannot be described well by the same fixed facts. A generic, typed field model is a product and contract change, not just a new layout.

This report draws on the repository's specification, design notes, screen captures and implementation, and on the linked primary documentation and research. Product comparisons are documentation reviews, not hands-on competitive usability tests. Studies in other settings suggest risks and design hypotheses; they do not establish measured effects in this app. Recommendations are design judgement, with effort estimates relative to the present project: **small** is a localized UI or copy change; **medium** spans screens or needs modest API work; **large** changes contracts, persistence, camera capabilities or multiple components. Validate each on a real Android device.

The current project has a bottom navigation, compact inventory with search and filters, selection and swipe affordances, a photo strip, a review screen and label/scan flows. The existing styles already define 48 CSS-pixel targets, light and dark tokens, large-text reflow handling and reduced-motion treatment for row swipes. These are implementation intentions, not proof of WCAG conformance or real-phone behavior. The README says the end-to-end loop has not yet been exercised on a real phone with a real model. Existing work in the working tree may be newer than the committed screen captures.

[ADR 0005](../../adr/0005-connectivity-and-offline.md) makes the server authoritative: only capture is an offline write; cached browsing may be read-only and review, changes and box creation require connectivity. The [identification schema](../../../contracts/schemas/identification-result.schema.json) has cable-specific facts, a single identification confidence and a separate recommendation; it rejects additional properties. The field model below is therefore a proposal requiring contract-first work and migration, not a capability the app already has. The old MVP and README use cable language; the user's broadened scope takes precedence for this research.

## 1. Dynamic, AI-chosen fields

### Evidence and comparison

| Comparable | Documented pattern | Implication, not a proven outcome |
| --- | --- | --- |
| [Google Lens in Photos](https://support.google.com/photos/answer/7539151?co=GENIE.Platform%3DAndroid) | A photo leads to subject-dependent details and actions. | Start with the object and useful facts, not a fixed universal form. |
| [Apple Photos Visual Look Up](https://support.apple.com/en-mide/guide/iphone/iph21c29a1cf/ios) | A photo's Info control exposes available lookup results. | Keep the photo available as evidence alongside the interpretation. This is lookup, not a reviewed inventory model. |
| [Notion properties](https://www.notion.com/help/database-properties) and [Airtable field types](https://support.airtable.com/articles/2361876459-field-type-overview) | Typed properties support structured entry; Airtable notes that changing types may fail to preserve values. | Type-aware editing is useful, but field definition and destructive conversion should be exceptional. |
| [Homebox](https://github.com/BunsDev/homebox-inventory/blob/main/docs/en/tips-tricks.md) | The documented version appends custom text fields to item details. | Optional details can extend a core record without an entire schema editor. |
| [Sortly](https://help.sortly.com/how-to-update-your-inventory) | Item details include custom fields and tags; changes and moves are recorded. | Keep edits attached to the item and make meaningful changes understandable. |
| [Memento](https://mementodatabase.com/faq.html) | Many field types, pages, subheaders and saved filters. | Its flexibility is a useful ceiling, not a reason to copy a database builder. |
| [Libib](https://support.libib.com/libib/website/library/item-overview.html) | Media-specific attributes, searchable tags, notes and limited custom fields. | Different kinds need different facts, with a lightweight escape hatch. |

Use one item page with photo, editable name and kind, decision and box, then **Details**. Place up to three useful populated facts first, in a stable kind-specific order: connectors and standard for a cable; brand, model and controlled device for a remote; title and author for a book. Show remaining populated facts below; an owner can expand unknown proposed facts and add a detail. This ordering is a hypothesis to test with actual household items, not an empirically established ranking. Avoid empty template fields and jargon such as “schema” or “property.”

Show “AI suggestion” beside unreviewed groups, with individual attribution in the edit view. An owner-confirmed AI value retains its AI origin and gets a separate confirmation state; an owner-edited value is owner-sourced. “Not known” is a legitimate value, distinct from “not applicable” and a removed field. Do not show numerical confidence unless it has been calibrated for this model and task; the current top-level score describes identification, not each fact or the keep/recycle recommendation. Avoid implying that an AI-generated rationale is independently verified evidence. A photo can support visible observations; a model's inference about compatibility or ownership is not necessarily visible.

### Recommendations for this app

1. **Large:** Introduce a contract-first, per-item typed field collection and maintain a legacy cable adapter; display core facts first and preserve unknown fields and their values through round trips.
2. **Medium:** Let a tap on a fact open its labeled inline editor, with Save and Cancel; keep the image in reach and retain all untouched facts. Show AI origin and confirmed state separately.
3. **Medium:** Offer “Add detail” with a label and text value by default; offer number, choice and list as advanced options. Allow removal of a proposed field with Undo; do not silently delete owner information when identification reruns.
4. **Small:** Use “Not known” for null and let the owner clear a value without inventing one. Never infer that an omitted fact is confirmed or irrelevant.
5. **Medium:** Display uncertainty in plain language tied to the specific fact when supported by the data; otherwise say “AI suggestion — check details.” Never propagate the existing overall score to every field.

## Proposed data model for dynamic fields as it affects the UI

The following is a minimal **proposed** representation for one field, not the current API. Names and validation need agreement in the contract before any server, MCP or phone change.

```json
{
  "key": "visible_length",
  "label": "Visible length",
  "type": "number",
  "value": 1.2,
  "unit": "m",
  "options": null,
  "source": "ai",
  "confidence": null,
  "editable": true,
  "review_state": "suggested"
}
```

`key` is a stable, item-local identifier and is never derived anew from a changed label. Reserve canonical keys for common facts; generate collision-resistant keys for owner additions and reject duplicate keys within an item. `label` is display text; it can differ from the key. `type` is `text`, `number`, `choice` or `list`. `value` is respectively string, finite number, option ID string, or array of strings; `null` means unknown. `unit` is an optional unit code displayed alongside a number; define allowed units and conversion explicitly rather than merely relabeling a value. `options` is an array of `{ "id": "...", "label": "..." }` only for choice; preserve unknown option IDs visibly rather than dropping them. `source` identifies the current value's origin (`ai` or `owner`), not the person who confirmed it. `review_state` is `suggested` or `confirmed`; owner edits become owner/confirmed, and explicit acceptance can make an AI value ai/confirmed. `confidence` is null or a field-specific 0–1 model score with documented semantics and calibration; it is not a probability unless evaluated as one. `editable: false` is reserved for system-managed values; AI-generated descriptive fields must remain owner-editable.

| Type | Read | Edit and validation |
| --- | --- | --- |
| Text | Label and text; wrap long content. | Labeled text input or textarea; empty becomes null; enforce sensible contract length. |
| Number | Localized number and unit; never append a unit to null. | Decimal-friendly input and separately labeled unit selector when relevant. Reject invalid or non-finite values; validate range and precision; convert explicitly when units change. |
| Choice | Human-readable option label. | Native select with a “Not known” option; preserve a custom/unknown existing value and allow the owner to add an option where supported. |
| List | Readable list, such as connector ends. | One labeled input per entry plus Add and Remove buttons; preserve order where meaningful; remove one entry without clearing the list. |

Distinguish `null` from an empty list only if the contract defines the latter as a known empty set; otherwise normalize deliberate clearing to null. Omission means no field is present, while `null` means the field exists but its value is unknown. If “not applicable” is needed, add a separately specified value-state rather than smuggling it into the text. A field removal removes it from this item only; retain an undo snapshot until persisted. Rename changes the label, not the key. Do not silently coerce existing values on type change: preview conversion and retain the original on failure, consistent with the risks documented by [Airtable](https://support.airtable.com/articles/2361876459-field-type-overview).

A plain JavaScript custom element can select a renderer from a fixed type-to-control map, create DOM nodes with `textContent`, associate each control with a real label and dispatch a typed change event. Validate at the client and contract/server boundary; constrain number of fields, lengths, option counts and allowed types. Render unsupported future types as readable, preserved data with an explanation instead of discarding them. Keep untrusted AI text as text, never executable markup. An identification rerun must stage new proposals separately and never overwrite owner-confirmed values without an explicit choice. Search indexing, old cable fields, edit endpoints, provenance and confirmation all need versioned migration; this shape alone does not implement them.

## 2. Review and confirm

The present specification separates an identification from a keep/recycle suggestion and requires a deliberate owner choice. Maintain that separation: “Keep” is a disposition decision, not proof that every fact was checked. One-tap acceptance can confirm the proposed identification and unchanged facts, with its scope clearly stated; Keep, Recycle and Leave undecided remain separate actions. For a mixed result, edit only wrong facts and accept the rest. After saving, show what changed and provide a durable way back to edit or undo.

Evidence on automation is cautionary rather than a recipe. In two experimental tasks, [Zhang et al.](https://arxiv.org/abs/2001.02114) found confidence information could improve calibration without necessarily improving joint decision accuracy. A separate [automation transparency experiment](https://doi.org/10.1186/s41235-024-00599-x) found transparency improved use accuracy but confidence information did not. These tasks are not household inventory; neither proves that a confidence badge prevents blind acceptance here.

Batching should speed triage, not hide individual decisions. A review queue can show photo, proposed name, a short reason and a visible Needs checking state; tap each row for details. Batch-confirm identification only after explicit selection and a preview of exactly which records and facts will be accepted. Keep/recycle decisions are distinct; do not batch-apply recycle merely because the model recommended it. Provide a clear result for partial failures and recovery for each item.

### Recommendations for this app

1. **Medium:** Present photo, suggested name, editable key facts and the reason together, followed by an explicit confirmation of identification and independent Keep, Recycle and Leave undecided controls.
2. **Medium:** Allow an owner to correct one field in place and confirm the remainder; persist provenance and the previous decision so it can be reversed.
3. **Small:** Say “AI suggestion” and “Could be a camera remote; check the model” when evidence supports that wording. Use “Could not identify” when it does not. Avoid invented percentages or claims that the model verified compatibility.
4. **Large:** Add a selected-items review queue with a count, preview and per-item results; measure whether batch acceptance increases missed errors before expanding it.

## 3. Capture

One item may need several views: a cable's two ends, a remote's front and model label, or a book's cover and spine. Make the boundary between **another view of this item** and **next item** explicit. Start with one photo per item and permit more without forcing a naming form. A session ends only when the owner chooses; the camera should return ready for the next item after local save, subject to real device capability and permission behavior.

Do not promise a captured photo is safe until the local outbox has actually committed it. Show “Saved on phone · Waiting to upload,” then “Uploading,” “Waiting for identification,” “Needs review,” or an actionable failure. Identification pending is distinct from upload pending; an unavailable agent is not a lost photo. Retry must keep the same outbox identity, consistent with ADR 0005's idempotent upload and hash acknowledgement. Android's [offline-first guidance](https://developer.android.com/topic/architecture/data-layer/offline-first) describes local writes and queued network work; the actual persistence and background guarantees must be tested in this Tauri implementation.

### Recommendations for this app

1. **Medium:** Make the saved-on-phone acknowledgement and next capture action prominent, with a small recent-item strip and a clear item count; never wait for AI before proceeding.
2. **Large:** Prototype a session camera with “Add view” and “Next item,” accessible labels and explicit local-save acknowledgement. Test whether the Android camera integration can return rapidly without losing images.
3. **Medium:** Provide per-item queue states, accessible Retry and useful failure text; distinguish local save failure from upload failure and identification delay.
4. **Small:** For a pending item show its photo, capture time, status and optional owner-entered name when server access permits; do not invent facts or suggest disposal before identification.

## 4. Inventory list

The existing compact row already provides a thumbnail, name, box and decision; retain that useful hierarchy. Default to recent capture, with name and optionally decision, kind or box grouping. Show “No box” and “Undecided” as meaningful groups. Do not group by AI-proposed kind as if verified. Search should include item name, kind, box name and dynamic field labels and values, including list entries and the displayed choice label; include suggested values but indicate their status in results. Define case folding, partial matching, numeric/unit behavior and offline cache scope. Server-indexed search across all records is a contract/API change; a cached subset cannot be described as a complete inventory search.

Gestures are shortcuts. [NN/g's tablet research](https://media.nngroup.com/media/reports/free/Tablet_Website_and_Application_UX.pdf) documents swipe ambiguity and poor discovery of gestures in its context; it does not quantify the failure rate for this app. [NN/g's confirmation guidance](https://www.nngroup.com/articles/confirmation-dialog/) recommends confirmation for serious consequences and undo where possible. For deletion, a short-lived toast alone is insufficient if permanent deletion follows before someone using TalkBack can reach it. A recoverable trash or persisted undo is the stronger design; if the backend cannot restore an item and its photos, require an explicit, named confirmation before irreversible deletion. Test accidental swipe thresholds and vertical scroll interaction on-device.

### Recommendations for this app

1. **Medium:** Keep concise thumbnail rows and expose search, filters and Select as visible controls. Make item status and selection state readable without color or a gesture.
2. **Large:** Search dynamic labels and values across the full server inventory; clearly mark cached results as partial or stale and never claim a global no-results result from a subset.
3. **Medium:** Add sort by recent/name and grouping by box, kind and decision, with counts and an accessible ungrouped option. Add saved filters only after testing recurring needs.
4. **Large:** Provide recoverable delete with a persistent undo or trash, including photos; until recovery exists, confirm irreversible deletion, name the item and give a non-swipe Delete route.
5. **Medium:** Give multi-select a visible count, Select all/Clear, Cancel and labeled actions; keep selection on partial failure and report which records were changed.

## 5. Boxes and QR labels

The existing box design assigns a stable code at creation and derives the QR from that code, so moving contents does not require reprinting. Put a readable short code and optional box name beside a high-contrast QR. The code, not a changing contents list, is the durable identity; a name printed on the label may become stale after renaming. [GS1's QR guidance](https://ref.gs1.org/guidelines/2d-in-retail/1.1.0/GS1-2DRetailPOS-Guideline-i1.1-r-2025-12-15) specifies a clear quiet zone of four module widths on each side and cautions about contrast and distorted modules. This standard is for retail scanning; validate the actual printer, paper, size, camera and distance at home rather than assuming a universal physical size.

After a successful scan, close the scanner and show the box name, code, item count and contents with a clear Add/move items action. If no match, camera permission is denied or a code is damaged, show a typed-code route and a retry. When offline, a code may be recognized but contents require server access; show a labeled stale cache only if it actually exists. Distinguish an unrecognized code from an unreachable server.

### Recommendations for this app

1. **Medium:** Print a stable readable code and QR with the full quiet zone; preview, print and reprint the same payload, and test physical output under realistic lighting and wear.
2. **Medium:** Scan directly to box contents; provide manual code entry, camera-permission recovery, and distinct no-match and offline messages.
3. **Large:** Let the owner select multiple items, choose a destination box or No box, preview the count, and see success and failures individually; undo only if actual server restoration is available.

## 6. Keep or recycle decisions

The [Kahneman, Knetsch and Thaler experiments](https://www.journals.uchicago.edu/doi/10.1086/261737) found an endowment effect in experimental market settings: ownership affected valuations. This does not show that any particular household item is clutter or that a prompt will improve its owner's decision. [KonMari's own description](https://konmari.com/about-the-konmari-method/) frames “spark joy” as a personal criterion; it is a method, not clinical evidence that this criterion works for everyone. A one-year rule is a common heuristic, but this research did not establish a controlled evidence base for a universal cutoff. Seasonal, emergency, accessibility, sentimental, legal and rarely used tools can be worth keeping.

Offer optional, neutral prompts such as “What does it work with?”, “Would it be difficult to replace?” or “Is this a seasonal or emergency item?” Ask only when the owner requests help. “Recycle” is a decision label, not evidence that an item is accepted by a local facility; batteries, electronics and hazardous materials can require special handling. Never diagnose hoarding, shame the owner, infer sentiment or perform disposal. Leave undecided available indefinitely.

### Recommendations for this app

1. **Small:** Keep all three decisions equally available and reversible; treat the AI suggestion as advice with a reason, never an automatic action.
2. **Small:** Offer optional neutral reflection prompts and a notes field; do not surface repeated reminders, streaks or an arbitrary one-year deadline.
3. **Medium:** If disposal guidance is introduced, use separately verified, locality-specific sources and show uncertainty; do not infer safe recycling from a photo.

## 7. Offline-first and trust

ADR 0005 is deliberately narrower than a fully offline-first inventory. Communicate separately whether the photo is stored locally, whether upload has been acknowledged, whether the server is reachable, and whether an agent has completed work. A Wi-Fi indicator alone cannot establish that the actual server is reachable. Show the last successful refresh for cached content and disable server-only operations with an explanation and a way to retry. Do not imply that edits or decisions will sync later under the current decision.

| Situation | Suggested message | Action |
| --- | --- | --- |
| Photo saved locally, no server | “Saved on this phone. Waiting to upload.” | View queue; Retry when reachable. |
| Local save fails | “Photo could not be saved. Try again.” | Retry capture; do not imply it is safe. |
| Upload fails | “Still on this phone. Upload failed.” | Show reason when safe and Retry. |
| Upload acknowledged, agent waiting | “Uploaded. Waiting for identification.” | Continue capturing. |
| Cached list | “Last updated earlier; may be out of date.” with actual time | Retry; read only. |
| Review or move while offline | “Connect to the server to save this change.” | Preserve unsaved input locally only if explicitly implemented; do not claim it is queued. |

Multiple-device or offline edits would need a separate decision, version checks and conflict UI. If later adopted, present owner values and server values side by side, say which is saved where and allow a deliberate resolution; never overwrite an owner-confirmed field silently. A generic “sync failed” cannot distinguish authentication, storage, server and agent problems. Avoid exposing sensitive diagnostics in ordinary messages.

### Recommendations for this app

1. **Medium:** Make the queue a durable, item-level view with accurate states and retry; only mark uploaded after the documented acknowledgement.
2. **Small:** Label stale cached content and clearly explain why review, edits and box creation are unavailable offline.
3. **Large:** Defer offline edits and conflict resolution to an explicit architecture decision; do not imply support based on the capture outbox.

## 8. Accessibility

[WCAG 2.2](https://www.w3.org/TR/WCAG22/) is the normative web standard; [W3C's mobile mapping](https://www.w3.org/TR/mobile-accessibility-mapping/) is informative and discusses hybrid apps, while [W3C's mobile overview](https://www.w3.org/WAI/standards-guidelines/mobile/) notes that the WCAG 2.2 mobile application guidance is in progress. Android recommends **48 × 48 dp** interactive targets ([Android accessibility guidance](https://developer.android.com/guide/topics/ui/accessibility/views/apps-views)). WCAG 2.2 AA's 2.5.8 minimum is **24 × 24 CSS pixels**, subject to exceptions; 44 × 44 CSS pixels is the enhanced AAA criterion. The project's 48 CSS-pixel minimum is a stronger design target, but CSS pixels and Android dp should not be assumed identical under every WebView scaling setting; measure on the actual device.

| Area | Requirement and app-specific check |
| --- | --- |
| Contrast | WCAG 1.4.3: normal text at least 4.5:1, large text 3:1; 1.4.11: essential control and state visuals 3:1 against adjacent colors. Check actual token pairings, focus indicators, status chips and both themes, including disabled-state context. Don't use color alone (1.4.1). |
| Zoom and text | Resize text to 200% without loss; reflow at equivalent 320 CSS pixels without two-dimensional scrolling except where permitted (1.4.4, 1.4.10). Exercise Android font/display scaling in the WebView as well as browser zoom; controls, sticky navigation and keyboard must not obscure content. |
| Gestures | Provide single-pointer non-drag alternatives (2.5.7) and keyboard operation; Select, row actions and buttons must cover long-press/swipe. Expose selected state using native checkbox or meaningful pressed state, and an accessible item-specific name. |
| TalkBack and focus | Logical DOM order follows visible order; use native buttons, labels, headings and list semantics. Announce result and errors politely, avoid repeating every upload progress update, move focus to the new screen heading and return it to the invoking control after dialogs. Test actual WebView/TalkBack behavior. |
| Motion and errors | Respect `prefers-reduced-motion`; avoid requiring animated feedback. Identify errors in text, associate with the input via `aria-describedby`, use `aria-invalid` where appropriate, and place focus at an error summary or field on failed save (3.3.1–3.3.3). Preserve entered values. |
| Time and recovery | Timed undo must be extendable or accompanied by a persistent recovery route where applicable; test timing and interruption against WCAG 2.2.1. Announce status without stealing focus (4.1.3). |

### Recommendations for this app

1. **Medium:** Audit all flows with TalkBack, keyboard, large text and Android display scaling, including photo capture, scanner, list selection, delete, errors and review; fix blockers before redesign polish.
2. **Medium:** Supply visible single-tap equivalents to all gestures and ensure controls expose names, roles, states and focus order; test dialogs and announcements on-device.
3. **Small:** Verify both themes' real foreground/background and focus pairings, reflow, non-color state cues and reduced motion; document actual measured failures rather than claiming conformance from tokens.
4. **Medium:** Give each dynamic editor a persistent label, explicit validation text and recoverable input; ensure status and undo remain reachable with assistive technology.

## 9. Visual design and microcopy

Use the existing restrained green, neutral surfaces, system font and light/dark tokens as the starting point. A prominent photograph and a few readable facts are more useful here than decorative illustrations. Put frequent one-handed actions near the bottom, but let large text reflow and avoid trapping the content beneath a fixed bar. [Android's navigation guidance](https://developer.android.com/design/ui/mobile/guides/layout-and-content/layout-and-nav-patterns) describes a three-to-five-destination navigation bar; the current three destinations fit that convention. Familiarity is a design rationale, not evidence that the current arrangement is optimal.

[Material Web](https://material-web.dev/about/intro/) supplies Material 3 web components and [CSS-token theming](https://material-web.dev/theming/material-theming/). It is an option, not a requirement: compare bundle cost, WebView compatibility, accessibility and maintenance before adding it. Prefer the existing small custom system and native HTML controls, borrowing Material's interaction conventions, until a specific component solves a measured problem. Avoid paid fonts, icons and assets; system fonts and existing or openly licensed assets suffice.

| Moment | Copy and action |
| --- | --- |
| First run | “Photograph an item. Identify it later. You decide what to keep.” Show Pair server and explain why pairing is needed; offer a safe route back if it fails. |
| No items | “No items yet. Photograph one to get started.” Capture item. |
| No search matches | “No items match these filters.” Clear filters; specify if only cached items were searched. |
| AI uncertain | “Could be a remote. The model number isn't visible.” Only use the second sentence if supported by actual evidence. |
| Unknown | “Not known” and Add detail; no accusatory “missing data.” |
| Error | “Couldn't upload. The photo is still on this phone.” Retry, only when local persistence is confirmed. |

Android's [onboarding guidance](https://developer.android.com/design/ui/mobile/guides/patterns/onboarding) recommends clear, helpful error tone. Pairing instructions should explain the server prerequisite, expected permissions, success and failure recovery without embedding actual connection details in this report. Photo sharing with an external model depends on the owner's agent setup; do not promise all processing stays on-device or even on the home server.

### Recommendations for this app

1. **Small:** Use explicit, calm microcopy for AI, unknown values, queue states and failures, with a practical next action.
2. **Medium:** Simplify first run to pairing, permission at point of use, first capture and queue explanation; offer retry and recovery without a tutorial carousel.
3. **Small:** Retain and refine existing design tokens and bottom navigation; use Material guidance and native HTML semantics before introducing a dependency.
4. **Medium:** Test the detail hierarchy, reachable controls and both themes on a mid-range phone, with glare, large text and one-handed use.

## 10. Measuring it

Run five moderated 25–35 minute sessions with people who actually sort household objects, including at least one participant who uses TalkBack and one who needs enlarged text if possible. Test accessibility with relevant users in addition to automated checks; one participant cannot represent all disabilities. Use a real phone, invented sample inventory and a safe test environment. Ask participants to think aloud without coaching, and record observable behavior and consented notes. [NN/g](https://www.nngroup.com/articles/why-you-only-need-to-test-with-5-users/) advocates repeated small qualitative rounds; five is not a statistically representative sample, an accessibility certification or a reliable success-rate estimate.

| Task, given without naming the control | Success and observation |
| --- | --- |
| Capture three different objects, adding a second view to one, with connection interrupted. | Three distinct items, correct photo association, local-save status understood; record time, mis-grouped photos and assistance. |
| Resume connection and find what is waiting and what needs attention. | Participant distinguishes queued, uploaded and identifying; notes next action and recovers a staged failure. |
| Correct a wrong AI model number, mark a genuinely unknown fact, then decide later. | Correct value survives, other values remain intact, owner can explain suggestion versus confirmed decision. |
| Find an item using an unusual descriptive field and move two items to a box. | Correct results, correct destination, selection count and outcome understood; record failed search terms and wrong moves. |
| Print or inspect a label and scan it; use manual entry for a damaged label. | Correct box and contents reached; no false success when offline. |
| Delete an item accidentally and recover it; operate the same flow without swipe. | Recovery works after the transient message, or participant sees an honest irreversible confirmation; observe keyboard/TalkBack access. |

Seed one plausible but incorrect AI result and one uncertain result; after review ask what the participant believes and why. Define completion, error, assistance and time before sessions. Report individual observations, severity and verbatim consented comments, not percentages from five people. Fix the most serious blockers, then repeat with fresh participants; separately assess photo durability after interruption and actual print/scan reliability.

For optional **local-only** instrumentation, default off and explain it. Store aggregate counts and coarse durations on the device: capture-to-local-save, queue state transitions and failures by category, review edits versus unchanged acceptance, undo use, search no-results and scan/manual-entry outcomes. Do not collect photo contents, names, dynamic values, search terms, unique identifiers or server details. Bound retention, provide a clear/export/delete control, and never transmit automatically. Counters are diagnostic signals, not proof of user intent or AI accuracy; corrections are not a ground-truth dataset.

### Recommendations for this app

1. **Small:** Run the five task-based qualitative sessions and log blockers, errors, assistance and observations separately for each person; fix and retest.
2. **Medium:** Add an opt-in, bounded local diagnostic summary only after defining each event and deletion policy; use no remote analytics.
3. **Medium:** Add separate device checks for offline interruption, TalkBack, text scaling, physical QR output and a mid-range phone; do not substitute a browser mock for these checks.

## What to change first

1. **Truthful capture and queue states** — protects the core promise and tells the owner when a photo is actually safe. Medium.
2. **Recoverable deletion and accessible alternatives** — prevents accidental loss and removes dependence on gestures. Large if server restoration is missing.
3. **Generic identification contract and migration** — unlocks household objects while preserving existing cable results and component boundaries. Large.
4. **Photo-centered dynamic details and inline correction** — makes variable AI fields usable without building a database editor. Medium after the contract.
5. **Separate identification confirmation from disposition** — prevents a keep/recycle tap from masquerading as fact verification. Medium.
6. **Real-device accessibility audit and fixes** — validates the hard requirement across TalkBack, large text, contrast and focus. Medium.
7. **Rapid capture session with explicit item/photo boundaries** — addresses the main repetitive physical task and multiple views. Large.
8. **Dynamic field search and clear cached-search scope** — makes the widened inventory findable without false completeness claims. Large.
9. **Scan-to-contents and bulk move with honest outcomes** — connects the physical box to the inventory and reduces repetitive assignment. Large.
10. **Five-person test and opt-in local diagnostics** — checks the riskiest assumptions before more polish or feature breadth. Medium.

## Risks and open questions

- **Schema and migration:** How should existing cable facts map to generic keys, and how will older clients preserve unknown fields? What API version and maximum field counts are appropriate? Existing `additionalProperties: false` rejects this proposal.
- **Review semantics:** Does accepting identification confirm all populated facts or only the name? Decide and label the scope; do not treat disposition as evidence of field review. What is the recovery and retention policy for deletions and accepted AI output?
- **Confidence and evidence:** Does any agent provide calibrated field-level confidence and observable evidence? If not, retain a null score and generic suggestion label. Per-field confidence cannot be inferred from the current overall score.
- **Capture reality:** Can the selected Tauri camera path support continuous capture, multiple images per item and reliable local persistence after process death? What happens when storage is full or permissions are revoked?
- **Offline scope:** Are cached photos, item lists and scan results actually available, and how old are they? Full offline editing, conflict resolution and background execution require new decisions and proof.
- **Search and scale:** How many items and arbitrary fields are expected? Search normalization, synonyms, units, indexing and privacy need definition; a partial cache cannot answer a complete query.
- **Physical labels:** Which printers, media and scan distances matter? How should renamed boxes be labeled, and how should invalid, damaged or duplicate physical labels be handled?
- **Disposition safety:** Local recycling rules and special items vary; a visual model cannot establish disposal safety or ownership. Confirm what guidance can be verified and maintained.
- **Evaluation:** No real-phone or participant evidence was produced for this report. Screenshots and documentation are not a substitute for actual accessibility, performance, reliability or usability testing.

## Sources

Repository sources: [README](../../../README.md); [MVP specification](../../spec/mvp.md); [process](../../process.md); [design guide](../README.md), [principles](../principles.md), [foundation](../foundation.md), [accessibility](../accessibility.md), [keep/recycle](../keep-recycle.md), [box label](../box-label.md), [screen captures and notes](../screens/); [UI approach ADR](../../adr/0003-ui-approach.md), [connectivity ADR](../../adr/0005-connectivity-and-offline.md); [identification contract](../../../contracts/schemas/identification-result.schema.json); and the current `apps/cables/ui` screens, shell and styles.

External sources read, grouped by purpose:

- Comparators: [Google Lens in Photos](https://support.google.com/photos/answer/7539151?co=GENIE.Platform%3DAndroid); [Apple Visual Look Up](https://support.apple.com/en-mide/guide/iphone/iph21c29a1cf/ios); [Notion database properties](https://www.notion.com/help/database-properties); [Airtable field overview](https://support.airtable.com/articles/2361876459-field-type-overview); [Homebox custom fields](https://github.com/BunsDev/homebox-inventory/blob/main/docs/en/tips-tricks.md); [Sortly inventory updates](https://help.sortly.com/how-to-update-your-inventory); [Memento FAQ](https://mementodatabase.com/faq.html); [Libib item overview](https://support.libib.com/libib/website/library/item-overview.html).
- AI and decision support: [Zhang et al., confidence and explanation in AI-assisted decisions](https://arxiv.org/abs/2001.02114); [transparency and automation confidence experiment](https://doi.org/10.1186/s41235-024-00599-x); [Kahneman, Knetsch and Thaler, endowment effect experiments](https://www.journals.uchicago.edu/doi/10.1086/261737); [KonMari method](https://konmari.com/about-the-konmari-method/).
- Standards and platform: [WCAG 2.2](https://www.w3.org/TR/WCAG22/); [W3C mobile accessibility mapping](https://www.w3.org/TR/mobile-accessibility-mapping/); [W3C mobile accessibility overview](https://www.w3.org/WAI/standards-guidelines/mobile/); [Android accessibility](https://developer.android.com/guide/topics/ui/accessibility/views/apps-views); [Android offline-first architecture](https://developer.android.com/topic/architecture/data-layer/offline-first); [Android navigation](https://developer.android.com/design/ui/mobile/guides/layout-and-content/layout-and-nav-patterns); [Android onboarding](https://developer.android.com/design/ui/mobile/guides/patterns/onboarding); [Material Web introduction](https://material-web.dev/about/intro/) and [theming](https://material-web.dev/theming/material-theming/); [GS1 2D barcode guidance](https://ref.gs1.org/guidelines/2d-in-retail/1.1.0/GS1-2DRetailPOS-Guideline-i1.1-r-2025-12-15).
- Usability methods and conventions: [NN/g tablet UX research](https://media.nngroup.com/media/reports/free/Tablet_Website_and_Application_UX.pdf); [NN/g confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/); [NN/g five-user testing](https://www.nngroup.com/articles/why-you-only-need-to-test-with-5-users/).
