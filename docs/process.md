# Working process

Adapted from the ideas in Matt Pocock's article [5 agent skills I use every day](https://www.aihero.dev/5-agent-skills-i-use-every-day), fitted to this project: beads for tickets, ADRs for decisions, and the owner's wish for autonomous progress on the MVP. Agents have no memory between sessions, so anything that matters is written down.

## 1. Align before building

Before planning or coding a feature, walk its design tree: list the decisions, which ones depend on which, and settle them in order.

- If the code, docs or ADRs can answer a question, read them instead of asking.
- If it is a design question that is not outward-facing, decide it, or put the question to GPT through its CLI, then record the decision in a ticket note or an ADR.
- Ask the owner only for outward-facing or hard-to-reverse things: creating remotes or accounts, pushing, spending money, deleting data, exposing a service, handling credentials.
- Do not write a plan document before the decisions are settled.

## 2. Write the spec

The spec lives in `docs/spec/`. It holds the problem, numbered user stories (the most important part), what is out of scope, and the seams where behaviour will be tested. Keep it current when scope changes. The MVP spec is [docs/spec/mvp.md](spec/mvp.md).

## 3. Slice into vertical tickets

- Each ticket is a thin vertical slice (a tracer bullet) that works through every layer it touches, not a horizontal layer such as "build the data model".
- The first slice should be the thinnest end-to-end path, so unknowns surface early. Widen after it works.
- A ticket is independently grabbable: it names the user stories it serves, has acceptance criteria and states what blocks it. Record blockers with `bd dep add`.
- A purely enabling ticket (a schema, a scaffold) is allowed when a slice needs it. Keep it to the minimum the slice needs.
- Tickets must stand alone: a reader with no context can start from the ticket, the spec and the ADRs.

## 4. Build test-first

For behaviour, work in small loops: choose the behaviour, write one failing test, make it pass, then look for something to simplify. Repeat.

- Test through public interfaces at the seams named in the spec.
- Mock only at system boundaries: the network, the camera, the clock, the object store. Do not mock the project's own modules.
- Design interfaces so they are easy to test. Do not extract tiny functions only so they can be tested.
- Do not close a ticket on a commit alone. Close it with evidence that the acceptance criteria hold.

## 5. Keep modules deep

Prefer a few modules with small, stable interfaces over many tiny ones. A reader should not have to jump through many files to understand one idea, and the places where components meet should be where the bugs are tested.

After a burst of development, and at least weekly while work is active, review the code for shallow modules and tightly coupled parts, and open tickets to deepen them. There is a standing ticket for this.

## 6. Use GPT through its CLI for second opinions

When a question or a plan needs challenge, consult GPT from inside the project. Share only what is already in the project, and verify what it says. Never send credentials, hostnames, addresses or personal details.
