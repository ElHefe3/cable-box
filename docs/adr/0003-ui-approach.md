# 0003 — UI approach for the Cables app

Status: **Accepted** on 2026-11-27 under the owner's standing instruction to proceed autonomously on the MVP; the owner can overrule it. Drafted by GPT, reviewed against the constraints in the design brief.  
Ticket: decl-blr.47

## Context

[ADR 0001](0001-platform-and-stack.md) leaves the frontend choice open inside the Tauri Android shell. The [MVP spec](../spec/mvp.md) calls for repeated offline capture, review with Undo, and browsing items and boxes. The [design principles](../design/principles.md) specify two tab stacks, preserved list position, and a common Back order for overlays and details. The [design brief](../design/README.md) requires static assets, Node 22 tooling, and few pinned dependencies. React and heavy TypeScript tooling are outside the owner's scope.

The current Tauri configuration packages `../ui` directly. The spike UI is disposable, and the [style guide](../design/styleguide.html) and [wireframes](../design/screens/index.html) already share the UI's token and component stylesheets.

## Options

| Criterion | Plain HTML, CSS and JavaScript with web components | Svelte with JavaScript and Vite |
| --- | --- | --- |
| Bundle size | Native custom elements and ES modules add no framework runtime. Handwritten DOM and state updates still count towards the packaged asset size. | Ships compiled components and the Svelte runtime code they use. Bundling and minification can offset some overhead. Actual size depends on the screens and shared code. |
| Node 22 tooling | Serve the files over local HTTP with a small Node 22 development harness. Tauri can package the same assets without a front-end compile step. Browser test tooling can be pinned separately. | Pin Svelte, Vite and its Svelte plugin, and use a lockfile. Select a mutually compatible set on Node 22. The Vite guide lists Node 22.12+ within that major. Build static output for Tauri in Node 22. |
| Desktop browser tests | Serve the app with the mock core adapter. Test through visible controls and page state, including Back, sync failures and Undo. | Run the same browser scenarios against the built app with the same mock adapter. The Vite server also supports fast iteration during development. |
| Android WebView | ES modules and autonomous custom elements need support on the target WebView. Light DOM lets the existing shared CSS apply directly. | Tauri can package Vite's static output with relative asset paths. Choose a build target for the device's WebView and check the browser APIs used by the app on the phone. |
| Solo maintenance | Fewer tool upgrades and a direct path from browser DevTools to source. The owner maintains rendering, event cleanup and focus preservation as screens gain states. | Reactive templates simplify conditional screens and list updates. The owner also maintains compiler and bundler versions, and still owns navigation, async state and focus behavior. |
| AI-agent edits | Agents can follow ordinary DOM events, markup and CSS. A small set of rendering and state conventions helps prevent different screens from handling the same transition differently. | Templates keep markup and reactive updates together. Agents need to follow one Svelte syntax version and verify edits in the compiled app and browser tests. |

[Custom elements (MDN)](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_custom_elements) · [Svelte and Vite setup (Svelte docs)](https://svelte.dev/docs/svelte/getting-started#Alternatives-to-SvelteKit) · [Node requirements (Vite guide)](https://vite.dev/guide/#scaffolding-your-first-vite-project) · [Relative asset paths (Vite docs)](https://vite.dev/config/shared-options.html#base) · [Asset embedding (Tauri docs)](https://v2.tauri.app/reference/config/#frontenddist)

## Recommendation

Use plain HTML, CSS and JavaScript with native web components for the MVP. Start with semantic HTML controls and the shared styles. Use light-DOM custom elements for repeated behavior such as the sync indicator and its upload-details action. Keep tab stacks, overlays, and focus and scroll restoration in one navigation module. Keep platform calls behind one UI adapter with Tauri and browser mock implementations. The UI renders the core's reported state, including pending saves and server-confirmed decisions. Durable capture and outbox recovery stay in the Rust core.

This keeps the static packaging path and gives the browser harness the same UI modules that ship on the phone. The cost is explicit DOM update and lifecycle code, especially when async status changes affect both a list and an open detail. Browser flow tests should exercise those updates through the shared adapter seam.

## What would change the recommendation

Revisit if review and box-management changes repeatedly require wiring the same state into several views, or if DOM replacement keeps breaking focus or scroll despite the shared navigation and rendering conventions. Compare one representative flow in both stacks, such as saving a review decision and undoing it while the item list and sync indicator reflect the latest state. Favor Svelte if it removes duplicated update logic while passing the same desktop flow tests and Android checks with a reproducible Node 22 build. Compare initial JS and CSS bytes, total packaged frontend assets with identical fixtures, and cold start and time to the next capture on the target phone.

## Verification

This proposal is based on the repo configuration, design documents and tool documentation. Comparative bundle sizes and timings, the mocked desktop flows, and Android behavior still need implementation evidence. On the phone, check offline launch, system Back and focus restoration, and the camera, outbox and QR flows. The owner confirms this ADR before `decl-blr.48` or `decl-blr.49` starts.
