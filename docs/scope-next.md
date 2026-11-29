# Scope: what to build next

Written 2026-11-29 from the owner's discovery notes (Google Drive project folder, 12 November 2026), the UX research in `docs/design/research/ux-research.md` and the state of the app. Nothing here is approved architecture; it is a proposal to cut tickets from.

## The problem, in the owner's words

A family has inherited household goods, some antiques and some garbage, piled so that even inspecting them is hard. They need to record that each thing exists, find it again, decide what to do with it without pressure, and see progress.

Principles from the discovery notes that the app must keep:

1. **Capture now, understand later.** One photo is a valid record. Unknown is a valid state.
2. **Capture is not publication.** Nothing is ever listed or sold by taking a photo.
3. **Respect sentiment.** Keep and undecided are fine outcomes; no pressure scores.
4. **Small and local.** No heavyweight stack; basic capture and browsing work offline.
5. **Money and space are measured separately,** and only when an item has really left.

## Where the app stands

Done: photo capture with an offline outbox, items and boxes with QR labels, any kind of item with AI-chosen fields, delete with Undo, search and one-tap filters, MCP identification queue, and an optional webhook so the agent starts when the owner asks.

Gaps against the notes, in the order they matter:

| # | Gap | Why it matters | Size |
| --- | --- | --- | --- |
| 1 | Dispositions are keep and recycle only. The notes say keep, sell, donate, discard and undecided. | The real decision is more than recycle. | Small: contract enum, API validation, buttons |
| 2 | No place for an asking price, size or where the item sits, as quick fields. | Needed for money and space progress. | Small: suggested owner fields, no schema change |
| 3 | No progress view. | The owner wants to see space reclaimed and money recovered. | Medium; show money and space separately, never a single score |
| 4 | Capture is one photo per tap. | Stacked goods need fast repeat capture. | Medium |
| 5 | One phone, one server. | Family members will join later. | Large, deliberately deferred |

## What established practice adds

Full notes with sources: [established-systems.md](design/research/established-systems.md).

- **The photo is itself part of letting go.** Research on downsizing (Cornell, Penn State and Texas field studies) found that photographing an item before it leaves, or keeping a photo or memento, makes giving it up easier. Capture-first is therefore not only a data step, it is the emotional step. Keep it fast and never gate it behind decisions.
- **Defer, do not force.** Four-box sorting (keep, donate, sell, discard) and the "maybe box" both give hard items a calm holding state. Undecided must be a first-class, easy-to-revisit outcome with no deadlines.
- **Record first, put away later.** Warehouse receiving and putaway separate "it arrived" from "it has a place". Our unknown location and optional box match that.
- **Counts of real things.** Cycle counting verifies a box at a time rather than stopping for a full audit; progress feedback (goal gradient) helps when it states facts and does not invent targets. Show items cleared, money received and space freed separately, only after something has left.
- **Skip what does not fit.** ABC ranking, FIFO and lot genealogy suit stock, not heirlooms. Existing open-source projects (Homebox, InvenTree, Grocy) show that asset-admin breadth is what to avoid; Homebox's locations and QR labels are the part worth matching, which we already have.

## Proposed order

1. Dispositions: add sell, donate, discard, and an Undecided filter chip so deferred items are easy to revisit.
2. Quick fields: suggest price, size and location on the item screen.
3. Progress: items cleared by outcome, with money and space listed side by side once the fields exist.
4. Rapid capture session.
5. Household sharing, only after the above prove useful.

## Design direction

The app is small, so the screens should be too: flat lists, one primary action per screen, counts that double as filters, and nothing that needs explaining. Prefer removing controls to adding them.
