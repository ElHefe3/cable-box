import { createTauriAdapter, itemFromOutbox, itemDisplayStatus } from "../api.mjs";

const photoUrl = new URL("./cable.svg", import.meta.url).href;
const fixtureDate = "2026-11-27T08:00:00Z";
const boxId = "00000000-0000-4000-8000-000000000100";
const boxAlphabet = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const samples = [
  ["queued", null, "queued", "undecided"],
  ["uploading", "Unknown cable", "queued", "undecided"],
  ["failed", "Unknown cable", "failed", "undecided"],
  ["identifying", "Unknown cable", "uploaded", "undecided"],
  ["needs_review", "USB-C cable", "uploaded", "undecided"],
  ["confirmed", "HDMI cable", "uploaded", "keep"],
];

export const fixtureNames = ["all", "many", ...samples.map(([status]) => status), "empty", "offline", "identification_failed", "review_keep", "review_prior", "review_human", "review_dark", "review_laptop", "review_unknown", "review_no_reason", "review_offline"];

/** @returns {import("../api.mjs").CableApi} */
export function createMockAdapter(requestedFixture = "all", {
  now = Date.now,
  wait = () => new Promise((resolve) => setTimeout(resolve, 350)),
  webhookConfigured = false,
} = {}) {
  const fixture = fixtureNames.includes(requestedFixture) ? requestedFixture : "all";
  const reviewFixture = fixture.startsWith("review_");
  /** @type {Map<string, import("../api.mjs").IdentificationResult>} */
  const results = new Map();
  /** What the server reports about the identification webhook; `nudges` records each Identify now. */
  const webhook = { configured: webhookConfigured, auto: false };
  const nudges = [];
  /** The agent's own fields per item, kept apart from the owner's edits. */
  const originals = new Map();
  /** @type {import("../api.mjs").Item[]} */
  const items = [];
  /** @type {import("../api.mjs").Box[]} */
  const boxes = fixture === "empty" || fixture === "offline" ? [] : [{
    id: boxId, label: "Desk cables", code: "BOX-7K3M", item_ids: [], created_at: fixtureDate,
  }];
  /** @type {import("../api.mjs").OutboxPhoto[]} */
  const records = samples.flatMap(([status, name, state, disposition], index) => {
    if (fixture !== "all" && fixture !== status && !(fixture === "offline" && status === "queued") && !(fixture === "identification_failed" && status === "identifying") && !(reviewFixture && status === "needs_review")) {
      return [];
    }
    const id = `00000000-0000-4000-8000-00000000000${index + 1}`;
    const attempted = state !== "queued";
    items.push({
      id, name, status: state === "uploaded" ? status : "draft", disposition, created_at: fixtureDate,
      photos: [{ id, url: photoUrl }],
      box_id: disposition === "keep" ? boxId : null,
    });
    const jobId = `00000000-0000-4000-8000-00000000001${index + 1}`;
    if (status === "identifying") {
      // With a webhook configured the sample job is still waiting in the queue, so Identify now has something to do.
      if (webhookConfigured) items.at(-1).job_status = "queued";
      results.set(id, { job_id: jobId, status: "claimed", recommendation: "undecided" });
    } else if (status === "needs_review") {
      items.at(-1).job_status = "identified";
      results.set(id, {
        job_id: jobId, status: "done", kind: "USB-C cable",
        recommendation: "recycle", reason: "The outer jacket appears split near one connector.",
        confidence: 0.85,
      });
    } else if (status === "confirmed") {
      results.set(id, {
        job_id: jobId, status: "done", kind: "HDMI cable",
        recommendation: "keep", reason: "Both connectors appear intact.", confidence: 0.93,
      });
    }
    // What the agent chose to record for each kind of item.
    const facts = {
      needs_review: { kind: "USB-C cable", fields: [
        { key: "connectors", label: "Connectors", type: "list", value: ["USB-C", "USB-C"], source: "ai" },
        { key: "length", label: "Visible length", type: "text", value: "About 1 m", source: "ai" },
        { key: "condition", label: "Condition", type: "text", value: "Split jacket near one connector", source: "ai" },
      ] },
      confirmed: { kind: "HDMI cable", fields: [{ key: "connectors", label: "Connectors", type: "list", value: ["HDMI", "HDMI"], source: "ai" }] },
    }[status];
    if (facts) Object.assign(items.at(-1), structuredClone(facts));
    return [{
      id, name: `sample-${index + 1}.svg`, state,
      content_type: "image/svg+xml", size: 0, sha256: "0".repeat(64),
      created_at: Date.parse(fixtureDate) / 1000,
      attempts: attempted ? 1 : 0,
      last_error: state === "failed" ? "Simulated upload failure" : null,
      server_id: state === "uploaded" ? id : null,
      ...(status === "uploading" ? { uploading: true } : {}),
    }];
  });
  // Many items, for scrolling and paging: 120 confirmed items, a quarter of each decision, every third one in the box.
  if (fixture === "many") {
    const decisions = ["keep", "sell", "recycle", "undecided"];
    for (let n = 1; n <= 120; n++) items.push({
      id: `00000000-0000-4000-8000-9${String(n).padStart(11, "0")}`, name: `Cable ${n}`, status: "confirmed", disposition: decisions[n % 4],
      created_at: new Date(Date.parse(fixtureDate) - n * 60000).toISOString(), photos: [{ id: `p${n}`, url: photoUrl }], box_id: n % 3 === 0 ? boxId : null, has_photo: true,
    });
  }
  if (fixture === 'identification_failed' && items.length) Object.assign(items[0], { status: 'identification_failed', job_status: 'failed', job_error: 'No agent finished the job.' });
  if (reviewFixture && items.length) {
    const item = items[0], result = results.get(item.id);
    if (fixture === "review_keep") { result.recommendation = "keep"; result.reason = "Both connectors appear intact."; }
    if (fixture === "review_prior") item.disposition = "keep";
    if (fixture === "review_human") { result.status = "needs-human"; result.reason = "The other connector is out of frame."; result.kind = null; Object.assign(item, { kind: null, fields: [] }); item.name = "Unknown item"; }
    if (fixture === "review_dark" || fixture === "review_laptop") { result.status = "needs-human"; result.reason = fixture === "review_dark" ? "The photo is too dark." : "This appears to be laptop internals."; result.kind = null; Object.assign(item, { kind: null, fields: [] }); item.name = "Unknown item"; }
    if (fixture === "review_unknown") { Object.assign(result, { kind: null, recommendation: "undecided", reason: null, confidence: null }); Object.assign(item, { kind: null, fields: [] }); item.name = "Unknown item"; }
    if (fixture === "review_no_reason") result.reason = null;
  }
  let flushTail = Promise.resolve();
  let pairedUrl = "https://example.invalid";

  async function invoke(command, args, options) {
    switch (command) {
      case "pair":
        if (!/^https?:\/\//.test(args.baseUrl) || !args.code.trim() || args.code === "ERROR") throw "Enter a valid server URL and pairing code.";
        pairedUrl = args.baseUrl; return { paired: true, base_url: pairedUrl };
      case "server_status": return { paired: Boolean(pairedUrl), base_url: pairedUrl };
      case "unpair": pairedUrl = null; return;
      case "app_info":
        return { data_dir: "mock://cables", outbox_count: records.length };
      case "fetch_photo": {
        // A real picture, so the small copy can be made from it. The id is in the colour, so each item's differs.
        const canvas = document.createElement("canvas"); canvas.width = 1200; canvas.height = 800;
        const context = canvas.getContext("2d"); context.fillStyle = `hsl(${(parseInt(String(args.itemId).slice(-3), 10) || 0) * 7 % 360} 60% 50%)`; context.fillRect(0, 0, 1200, 800);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
        const bytes = new Uint8Array(await blob.arrayBuffer()); let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte);
        return { data_base64: btoa(binary), content_type: "image/png" };
      }
      case "list_outbox":
        return structuredClone(records);
      case "save_photo": {
        // Same shape as the real command: photos arrive as base64 text, as on Android.
        if (typeof args?.dataBase64 !== "string") {
          throw new Error("expected photo data as base64 text");
        }
        const bytes = Uint8Array.from(atob(args.dataBase64), (char) => char.charCodeAt(0));
        const name = args.name ?? "photo";
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
        const createdAt = now();
        const id = crypto.randomUUID();
        const outbox = {
          id, name, sha256, state: "queued", size: bytes.byteLength,
          content_type: args.contentType ?? "application/octet-stream",
          created_at: Math.floor(createdAt / 1000), attempts: 0,
          last_error: null, server_id: null,
        };
        records.unshift(outbox);
        items.unshift({ ...itemFromOutbox(outbox), photos: [{ id, url: photoUrl }] });
        return { ...outbox };
      }
      case "flush_outbox": {
        if (!args && !pairedUrl) throw new Error("Pair this phone first.");
        if (args && !/^https?:\/\//.test(args.baseUrl?.trim() ?? "")) {
          throw new Error("server URL must start with http:// or https://");
        }
        const flush = flushTail.then(async () => {
          const pending = records.filter(({ state }) => state !== "uploaded");
          const report = { uploaded: 0, failed: 0, remaining: 0 };
          for (const outbox of pending) {
            outbox.uploading = true;
            try {
              await wait();
            } finally {
              delete outbox.uploading;
            }
            outbox.attempts += 1;
            if (fixture === "offline") {
              outbox.state = "failed";
              outbox.last_error = "Simulated offline connection";
              report.failed += 1;
            } else {
              const item = items.find(({ id }) => id === outbox.id);
              if (item.status === "draft") item.status = "identifying";
              outbox.state = "uploaded";
              outbox.last_error = null;
              outbox.server_id = outbox.id;
              results.set(item.id, {
                job_id: crypto.randomUUID(), status: "claimed", recommendation: "undecided",
              });
              report.uploaded += 1;
            }
          }
          report.remaining = records.filter(({ state }) => state !== "uploaded").length;
          return report;
        });
        flushTail = flush.catch(() => {});
        return flush;
      }
      default:
        throw new Error(`Unknown mock Tauri command: ${command}`);
    }
  }

  function checkBox(boxId) {
    if (boxId != null && !boxes.some(({ id }) => id === boxId)) throw new Error("Box not found.");
  }

  function boxSnapshot(box) {
    return { ...box, item_ids: items.filter(({ box_id }) => box_id === box.id).map(({ id }) => id) };
  }

  let nextCode = 0;
  return {
    ...createTauriAdapter(invoke),
    async printLabel() { return { printed: true }; },
    async listItems({ q = "", boxId = "", disposition = "", status = "" } = {}) {
      return structuredClone(items.filter(item => (!q || [item.name, item.notes, item.kind].some(value => value?.toLowerCase().includes(q.toLowerCase()))) && (!boxId || item.box_id === boxId) && (!disposition || item.disposition === disposition) && (!status || itemDisplayStatus(item, records.find(record => record.id === item.id)) === status)));
    },
    async loadItemPhotos(id) {
      const item = items.find(entry => entry.id === id);
      if (!item) throw new Error('Item not found.');
      return structuredClone(item);
    },
    async addItemPhoto(id, file) {
      const item = items.find(entry => entry.id === id);
      if (!item) throw new Error('Item not found.');
      if (fixture === 'offline') throw new Error('Network unavailable');
      await wait();
      const photoId = crypto.randomUUID();
      item.photos.push({ id: photoId, url: URL.createObjectURL(file) });
      if (results.get(id)?.status === 'needs-human' || item.status === 'identification_failed') {
        item.status = 'identifying'; item.job_status = 'queued'; results.delete(id);
      }
      return { id: photoId, sha256: 'mock' };
    },
    async getIdentification(itemId) {
      return structuredClone(results.get(itemId) ?? null);
    },
    async resubmitIdentification(id, prompt = '') {
      const item = items.find(entry => entry.id === id);
      if (!item || !item.job_status || ['queued', 'claimed'].includes(item.job_status)) throw new Error('Cannot resubmit (409)');
      const text = String(prompt ?? '').trim();
      if (text.length > 500) throw new Error('The hint is too long (422)');
      item.status = 'identifying'; item.job_status = 'queued'; item.job_error = null; item.job_prompt = text || null;
      return structuredClone(item);
    },
    async retryIdentification(id) {
      const item = items.find(entry => entry.id === id);
      if (!item || item.status !== 'identification_failed') throw new Error('Job cannot be retried (409)');
      item.status = 'identifying'; item.job_status = 'queued'; item.job_error = null;
      return structuredClone(item);
    },
    async listBoxes({ q = "" } = {}) {
      return boxes.filter(box => box.label.toLowerCase().includes(q.toLowerCase())).map(boxSnapshot);
    },
    async createItem({ name, notes, kind = null, fields = [], box_id } = {}) {
      if (!name?.trim()) throw new Error("Enter a name.");
      if (fixture === "offline") throw new Error("Network unavailable");
      checkBox(box_id);
      const item = {
        id: crypto.randomUUID(), photos: [], status: "draft", disposition: "undecided",
        created_at: new Date(now()).toISOString(), name, notes, kind, box_id,
        fields: fields.map((field) => ({ ...field, source: "owner" })),
      };
      items.unshift(item);
      return structuredClone(item);
    },
    async getIdentifyWebhook() { return { ...webhook }; },
    async identifyNow(id) {
      const item = items.find(entry => entry.id === id);
      if (!webhook.configured) throw new Error("This server has no identification webhook");
      if (item?.job_status !== "queued") throw new Error("Only an item waiting in the queue can be identified now");
      nudges.push(id); return { requested: true, throttled: false };
    },
    async setAutoIdentify(auto) {
      if (auto && !webhook.configured) throw new Error("This server has no identification webhook");
      webhook.auto = auto; return { auto_identify: auto };
    },
    async deleteBox(id) {
      const index = boxes.findIndex((entry) => entry.id === id);
      if (index < 0) throw new Error("Box not found.");
      boxes.splice(index, 1);
      for (const item of items) if (item.box_id === id) item.box_id = null;
    },
    async deleteItem(id) {
      const index = items.findIndex((entry) => entry.id === id);
      if (index < 0) throw new Error("Item not found.");
      items.splice(index, 1);
      const record = records.findIndex((entry) => entry.id === id);
      if (record >= 0) records.splice(record, 1);
      for (const box of boxes) box.item_ids = box.item_ids.filter((entry) => entry !== id);
      results.delete(id);
    },
    async updateItem(id, changes) {
      const item = items.find((entry) => entry.id === id);
      if (!item) throw new Error("Item not found.");
      checkBox(changes.box_id);
      for (const field of ["name", "notes", "kind", "box_id", "disposition", "status"]) {
        if (Object.hasOwn(changes, field)) item[field] = changes[field];
      }
      // Like the server: the owner's list replaces the agent's fields with the same key and adds the rest.
      if (Object.hasOwn(changes, "fields")) {
        const mine = new Map(changes.fields.map((field) => [field.key, { ...field, source: "owner" }]));
        if (!originals.has(id)) originals.set(id, (item.fields || []).filter((field) => field.source === "ai"));
        const original = originals.get(id);
        item.fields = [...original.map((field) => mine.get(field.key) ?? field), ...[...mine.values()].filter((field) => !original.some((o) => o.key === field.key))];
      }
      return structuredClone(item);
    },
    async createBox({ label, description }) {
      label = label.trim();
      if (!label) throw new Error("Enter a box label.");
      let code;
      do {
        if (nextCode >= boxAlphabet.length ** 4) throw new Error("No box codes available.");
        let number = nextCode++;
        let suffix = "";
        for (let index = 0; index < 4; index++) {
          suffix = boxAlphabet[number % boxAlphabet.length] + suffix;
          number = Math.floor(number / boxAlphabet.length);
        }
        code = `BOX-${suffix}`;
      } while (boxes.some((box) => box.code === code));
      const box = { id: crypto.randomUUID(), label, description, code, item_ids: [], created_at: new Date(now()).toISOString() };
      boxes.push(box);
      return boxSnapshot(box);
    },
  };
}
