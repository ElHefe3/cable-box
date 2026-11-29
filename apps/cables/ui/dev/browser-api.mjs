import { createMockAdapter, fixtureNames } from "./mock-core.mjs";

const requested = new URLSearchParams(window.location.search).get("fixture");
export const fixture = fixtureNames.includes(requested) ? requested : "all";
export const api = createMockAdapter(fixture, { webhookConfigured: new URLSearchParams(window.location.search).get("webhook") === "on" });
