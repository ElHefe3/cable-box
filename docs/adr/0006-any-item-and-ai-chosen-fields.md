# 0006 — Any household item, with fields the AI chooses

Status: **Accepted** on 2026-11-29 under the owner's standing instruction to proceed autonomously on the MVP.
Ticket: decl-blr.79

## Context

The app began as a cable sorter, so the identification result had a fixed `cable` object (type, connectors, length, standard, condition) and the screens showed exactly those facts. The owner now photographs anything: an XLR lead, a camera remote, a book. A remote has a brand and a model, not connectors. A fixed form would show empty cable fields for things that are not cables and have no place for the facts that matter.

The UX research (`docs/design/research/ux-research.md`) reached the same conclusion: a typed, per-item field list is a contract change, not a layout change, and it must keep the AI's suggestion and the owner's correction apart.

## Options considered

1. **A fixed superset of fields** (brand, model, length, connectors, title, author, and so on). Simple, but it grows without end and most fields are empty for most items.
2. **Free text only.** One description box. Searchable, but nothing is structured, so the owner cannot correct one fact without retyping the rest.
3. **A kind and a list of fields chosen per item.** The agent names what the thing is and lists the facts worth recording for that kind. The owner edits values and adds their own.

## Decision

Option 3.

- **Result.** `identification-result.schema.json` gains `kind` (what it is, up to 80 characters) and `fields`: up to 20 entries of `{key, label, type, value, unit}`. `type` is `text` (default), `number` or `list`. `value` may be null: the field matters but the photo does not show it. The old `cable` object stays valid so results already stored keep working; the API turns it into `kind` and `fields` when it reads them.
- **Owner edits.** The item stores `kind` and `details`, the owner's list. On read the API returns `fields`: the agent's fields, with the owner's replacing the agent's of the same key, then the owner's additions. Each field carries `source` (`ai` or `owner`). The identification result itself is never rewritten, so the AI's view stays on record and a later re-identification cannot overwrite what the owner confirmed.
- **Writes.** `PATCH /items/{id}` takes `kind` and `fields`. The phone sends only the fields the owner changed or added; untouched suggestions stay the AI's. An empty list clears the owner's edits.
- **Agent guidance.** The MCP `submit_result` description tells the agent that any household item is valid, to name the kind, to choose a small set of fields the photo supports, and to omit rather than guess.
- **Screens.** The item, review and edit screens render whatever fields the item has, in order, from one shared module. An edited value is marked "Edited", the rest are shown as the AI's suggestion. Clearing a value means "not known". Only the owner's own additions can be removed.
- **Search.** The server searches `kind`, the owner's fields and the result, so a model number or an author is findable.

## Not decided here

- `choice` fields with options, per-field confidence and a separate confirmed state were proposed in the research. They need evidence that they help first.
- The phone-only `manual_identification` store is no longer used by any screen. It is removed in a follow-up ticket.
- Re-identification: how a new result is offered next to owner-confirmed values.

## Consequences

- A change of the identification contract: the committed bundle, the phone's generated types and the MCP description change with it.
- The `cable_type` column and field stay in the API for older clients and are deprecated. New code uses `kind`.
- The agent can propose a poor field set. The owner can fix values and add details but cannot delete a suggested field; they clear it instead. That is deliberate for now and worth revisiting after real use.
