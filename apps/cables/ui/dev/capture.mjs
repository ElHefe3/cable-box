import { start } from "../main.js";
import { api, fixture } from "./browser-api.mjs";

const scenario = new URLSearchParams(location.search).get("capture_scenario");
let records = [];
const evidenceApi = scenario ? { ...api,
  serverStatus: async () => ({ paired: scenario !== "unpaired", base_url: null }),
  listOutbox: async () => records,
  savePhoto: async file => {
    if (scenario === "failure") throw new Error("Outbox storage is full");
    const state = ["queued", "uploaded", "failed"][records.length % 3];
    const record = { id: `sample-${records.length}`, name: file.name, state, last_error: state === "failed" ? "Server unavailable" : null, size: file.size, created_at: 1795770000 };
    records = [...records, record]; return record;
  },
  flushOutbox: async () => ({ uploaded: 0, failed: 1, remaining: 2 }),
} : api;
start(evidenceApi, {
  offline: fixture === "offline" || fixture === "review_offline",
  mockConnected: true,
  captureIllustration: new URL("./cable.svg", import.meta.url).href,
});
