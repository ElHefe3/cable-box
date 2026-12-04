import assert from "node:assert/strict";
import { test } from "node:test";
import { createTauriAdapter, itemDisplayStatus, itemFromOutbox } from "../api.mjs";
import { createMockAdapter } from "./mock-core.mjs";

test('failed identification maps server fields and retries through the core', async () => {
  let failure;
  const item = { id: 'one', status: 'identification_failed', job_status: 'failed', job_error: 'No result', disposition: 'undecided', result: null };
  const calls = [];
  const api = createTauriAdapter(async (command, args) => {
    calls.push([command, args]);
    if (command === 'fetch_items') return { items: [item] };
    if (command === 'fetch_photo') throw 'missing';
    if (failure) throw failure;
    return { ...item, status: 'identifying', job_status: 'queued', job_error: null };
  });
  const [mapped] = await api.listItems();
  assert.equal(mapped.status, 'identification_failed');
  assert.equal(mapped.job_status, 'failed'); assert.equal(mapped.job_error, 'No result');
  assert.equal((await api.retryIdentification('one')).job_status, 'queued');
  assert.deepEqual(calls.at(-1), ['server_call', { method: 'POST', path: '/items/one/retry' }]);
  for (failure of ['409 conflict', 'network unavailable']) await assert.rejects(api.retryIdentification('one'), new RegExp(failure));
});

test('resubmitting sends the trimmed hint only when there is one and maps the hint back', async () => {
  const calls = [];
  const api = createTauriAdapter(async (command, args) => {
    calls.push([command, args]);
    return { id: 'one', status: 'draft', job_status: 'queued', job_prompt: args.body?.prompt ?? null, disposition: 'undecided', result: null };
  });
  const withHint = await api.resubmitIdentification('one', '  a laptop charger  ');
  assert.deepEqual(calls.at(-1), ['server_call', { method: 'POST', path: '/items/one/resubmit', body: { prompt: 'a laptop charger' } }]);
  assert.equal(withHint.job_prompt, 'a laptop charger');
  const without = await api.resubmitIdentification('one', '   ');
  assert.deepEqual(calls.at(-1), ['server_call', { method: 'POST', path: '/items/one/resubmit', body: {} }]);
  assert.equal(without.job_prompt, null);
});

test("both adapters expose the same operations and native stubs reject without invoking", async () => {
  const native = createTauriAdapter(() => assert.fail("no native command exists"));
  const mock = createMockAdapter("all");
  assert.deepEqual(Object.keys(native).sort(), Object.keys(mock).sort());

});

test("native adapter sends only registered IPC commands and keeps command results intact", async () => {
  const calls = [];
  const adapter = createTauriAdapter(async (...args) => {
    calls.push(args);
    return args[0];
  });
  assert.equal(await adapter.appInfo(), "app_info");
  assert.equal(await adapter.listOutbox(), "list_outbox");
  assert.equal(await adapter.savePhoto(new File([Uint8Array.of(1, 2)], "café cable.jpg", { type: "image/jpeg" })), "save_photo");
  assert.equal(await adapter.savePhoto(new Blob(["sample"])), "save_photo");
  assert.equal(await adapter.flushOutbox("https://example.invalid", "sample"), "flush_outbox");
  assert.deepEqual(calls, [
    ["app_info"],
    ["list_outbox"],
    // Android cannot send raw IPC bodies, so photos travel as base64 text in a normal JSON command.
    ["save_photo", { name: "café cable.jpg", contentType: "image/jpeg", dataBase64: "AQI=" }],
    ["save_photo", { name: "photo", contentType: "application/octet-stream", dataBase64: "c2FtcGxl" }],
    ["flush_outbox", { baseUrl: "https://example.invalid", token: "sample" }],
  ]);
  const failed = createTauriAdapter(async () => { throw "Disk full"; });
  await assert.rejects(failed.listOutbox(), (error) => error === "Disk full");
});

test("fixture inventory separates item, identification and upload state", async () => {
  const mock = createMockAdapter("all");
  const items = await mock.listItems();
  assert.deepEqual(items.map(({ status }) => status), [
    "draft", "draft", "draft", "identifying", "needs_review", "confirmed",
  ]);
  const outbox = await mock.listOutbox();
  assert.deepEqual(items.map((item) => itemDisplayStatus(item, outbox.find(({ id }) => id === item.id))), [
    "queued", "uploading", "failed", "identifying", "needs_review", "confirmed",
  ]);
  const review = items.find(({ status }) => status === "needs_review");
  const result = await mock.getIdentification(review.id);
  assert.equal(result.status, "done");
  assert.equal(result.recommendation, "recycle");
  assert.equal(review.disposition, "undecided");
  assert.equal(await mock.getIdentification(items[0].id), null);
  const [box] = await mock.listBoxes();
  assert.equal(box.code, "BOX-7K3M");
  assert.deepEqual(box.item_ids, items.filter(({ box_id }) => box_id === box.id).map(({ id }) => id));
  items[0].photos.length = 0;
  result.kind = "mutated";
  box.item_ids.length = 0;
  assert.ok((await mock.listItems())[0].photos.length);
  assert.equal((await mock.getIdentification(review.id)).kind, "USB-C cable");
  assert.ok((await mock.listBoxes())[0].item_ids.length);
});

test("mock item edits and box membership share one source of truth", async () => {
  const mock = createMockAdapter("empty", { now: () => Date.parse("2026-11-27T09:00:00Z") });
  const first = await mock.createBox({ label: "Desk leads" });
  const second = await mock.createBox({ label: "Spare leads" });
  assert.notEqual(first.code, second.code);
  const item = await mock.createItem({ name: "Sample lead" });
  assert.deepEqual([item.status, item.disposition, item.created_at], ["draft", "undecided", "2026-11-27T09:00:00.000Z"]);
  await mock.updateItem(item.id, { notes: "Unmarked", box_id: first.id, disposition: "keep", status: "confirmed" });
  assert.deepEqual((await mock.listBoxes()).map(({ item_ids }) => item_ids), [[item.id], []]);
  await assert.rejects(mock.updateItem(item.id, { box_id: "missing", notes: "Do not save" }), /box/i);
  await mock.updateItem(item.id, { box_id: second.id });
  assert.deepEqual((await mock.listBoxes()).map(({ item_ids }) => item_ids), [[], [item.id]]);
  await mock.updateItem(item.id, { box_id: null });
  assert.deepEqual((await mock.listBoxes()).map(({ item_ids }) => item_ids), [[], []]);
  const [updated] = await mock.listItems();
  assert.equal(updated.notes, "Unmarked");
  assert.equal(updated.disposition, "keep");
  assert.equal(updated.status, "confirmed");
  assert.equal(updated.box_id, null);
  assert.deepEqual(await mock.listOutbox(), []);
});

test("native outbox records can project local drafts without inventing a job", () => {
  const record = { id: "local-photo", created_at: 1795770000, state: "uploaded" };
  const item = itemFromOutbox(record);
  assert.deepEqual(item, {
    id: "local-photo", created_at: "2026-11-27T09:00:00.000Z", photos: [], status: "draft", disposition: "undecided", outbox_only: true, has_photo: true,
  });
  assert.equal(itemDisplayStatus(item, record), "uploaded");
});

test("an unconfirmed outbox record takes precedence over a server item status", () => {
  const item = { status: "identifying" };
  assert.equal(itemDisplayStatus(item, { state: "queued" }), "queued");
  assert.equal(itemDisplayStatus(item, { state: "failed" }), "failed");
  assert.equal(itemDisplayStatus(item, { state: "uploaded" }), "identifying");
});
import { readFile } from "node:fs/promises";
test("native server inventory and pairing are adapted without exposing credentials", async () => {
  const result = JSON.parse(await readFile(new URL("../../../../contracts/examples/identification-result.example.json", import.meta.url)));
  const calls = [];
  const native = createTauriAdapter(async (command, args) => {
    calls.push([command, args]);
    if (command === "fetch_items") return { items: [{ id: "one", status: "needs_review", disposition: "undecided", result, created_at: "2026-01-01" }, { id: "two", status: "draft", disposition: "undecided", result: null, created_at: "2026-01-01" }] };
    if (command === "fetch_photo") { if (args.itemId === "two") throw "missing"; return { content_type: "image/png", data_base64: "AQI=" }; }
    if (command === "pair") return { paired: true, base_url: "https://example.invalid", token: "secret" };
    if (command === "server_status") return { paired: true, base_url: "https://example.invalid", token: "secret" };
  });
  const items = await native.listItems();
  assert.equal(items[0].status, "needs_review");
  // Photos are not fetched with the list; they load for the rows on screen.
  assert.deepEqual(items[0].photos, []);
  assert.equal(calls.some(([command]) => command === "fetch_photo"), false);
  await native.ensurePhotos(["one", "two"]);
  assert.ok(native.photoOf("one").url.startsWith("blob:"));
  assert.equal(native.photoOf("two")?.url, undefined);
  assert.ok((await native.listItems())[0].photos[0].url.startsWith("blob:"));
  assert.equal(items[1].status, "draft");
  assert.deepEqual(items[1].photos, []);
  const mapped = await native.getIdentification("one");
  assert.equal(mapped.kind, "USB cable");
  assert.equal(mapped.recommendation, "recycle");
  assert.equal(mapped.reason, result.recommendation.reason);
  assert.equal(await native.getIdentification("two"), null);
  assert.equal(JSON.stringify(await native.pair("https://example.invalid", " code ", "Phone")).includes("secret"), false);
  assert.equal(JSON.stringify(await native.serverStatus()).includes("secret"), false);
  await native.flushOutbox();
  assert.deepEqual(calls.at(-1), ["flush_outbox", undefined]);
  await assert.rejects(createTauriAdapter(async () => { throw "Invalid code"; }).pair("x", "y", "z"), /Invalid code/);
});


test("native writes map supported fields, preserve server responses", async () => {
  const calls = [];
  let item = { id: "one", name: "Old", notes: null, box_id: "box", disposition: "undecided", result: null, created_at: "2026-01-01" };
  const box = { id: "box", label: "Desk", description: null, code: "BOX-2345", item_ids: ["one"], created_at: "today", updated_at: "later" };
  const api = createTauriAdapter(async (command, args) => {
    calls.push([command, args]);
    if (command === "fetch_items") return { items: [item] };
    if (command === "fetch_photo") throw "missing";
    if (args?.method === "GET") return { boxes: [box] };
    if (args?.method === "POST") return box;
    if (args?.method === "PATCH") { item = { ...item, ...args.body, disposition: "keep" }; return item; }
  });
  await api.listItems();
  const updated = await api.updateItem("one", { name: "New", notes: "note", kind: "USB", fields: [{ key: "length", label: "Length", value: "1m" }], box_id: null, disposition: "recycle", status: "confirmed" });
  assert.deepEqual(calls.at(-1), ["server_call", { method: "PATCH", path: "/items/one", body: { name: "New", notes: "note", kind: "USB", fields: [{ key: "length", label: "Length", value: "1m" }], box_id: null, disposition: "recycle" } }]);
  assert.equal(updated.disposition, "keep"); assert.equal(updated.box_id, null);
  assert.deepEqual(await api.listBoxes(), [{ id: "box", label: "Desk", description: null, code: "BOX-2345", item_ids: ["one"], created_at: "today" }]);
  assert.deepEqual(calls.at(-1), ["server_call", { method: "GET", path: "/boxes" }]);
  await api.createBox({ label: "Desk", description: null });
  assert.deepEqual(calls.at(-1), ["server_call", { method: "POST", path: "/boxes", body: { label: "Desk", description: null } }]);
});

test("native rejects failed writes", async () => {
  const item = { id: "one", disposition: "undecided", result: null };
  const api = createTauriAdapter(async (command) => {
    if (command === "fetch_items") return { items: [item] };
    if (command === "fetch_photo") throw "missing";
    throw "Box does not exist (422 Unprocessable Entity)";
  });
  await api.listItems();
  await assert.rejects(api.updateItem("one", { box_id: "bad" }), /Box does not exist/);
});

test("printLabel uses the Android print bridge when present", async () => {
  const calls = [];
  globalThis.AndroidPrint = { isAvailable: () => true, printHtml: (html, name, layout) => { calls.push({ html, name, layout }); return true; } };
  try {
    const api = createTauriAdapter(async () => { throw new Error("no core call expected"); });
    const out = await api.printLabel("<svg></svg>", "sticker");
    assert.deepEqual(out, { printed: true });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].layout, "sticker");
    assert.ok(calls[0].html.includes("<svg></svg>"));
    assert.match(calls[0].html, /@page\s*\{[^}]*size:\s*50mm 30mm/);
    await api.printLabel("<svg></svg>", "sheet");
    assert.match(calls[1].html, /size:\s*A4/);
  } finally { delete globalThis.AndroidPrint; }
});

test("printLabel reports NOT_IMPLEMENTED when there is no bridge or it refuses", async () => {
  const api = createTauriAdapter(async () => null);
  await assert.rejects(() => api.printLabel("<svg></svg>", "sticker"), { code: "NOT_IMPLEMENTED" });
  globalThis.AndroidPrint = { isAvailable: () => true, printHtml: () => false };
  try { await assert.rejects(() => api.printLabel("<svg></svg>", "sticker"), { code: "NOT_IMPLEMENTED" }); }
  finally { delete globalThis.AndroidPrint; }
});

test("deleting an item calls the server and forgets it, in both adapters", async () => {
  const calls = [];
  const api = createTauriAdapter(async (command, args) => {
    calls.push([command, args]);
    if (command === "fetch_items") return { items: [{ id: "one", disposition: "undecided", result: null }] };
    if (command === "fetch_photo") throw "missing";
    return null;
  });
  await api.listItems();
  await api.deleteItem("one");
  assert.deepEqual(calls.at(-1), ["server_call", { method: "DELETE", path: "/items/one" }]);
  await assert.rejects(api.updateItem("one", { name: "x" }), /Item not found|undefined/);
  const failing = createTauriAdapter(async () => { throw "Item not found (404 Not Found)"; });
  await assert.rejects(failing.deleteItem("one"), /404/);
  const mock = createMockAdapter("all");
  const [first] = await mock.listItems();
  await mock.deleteItem(first.id);
  assert.ok(!(await mock.listItems()).some(item => item.id === first.id));
  await assert.rejects(mock.deleteItem(first.id), /not found/);
  assert.equal(itemFromOutbox({ id: "a", created_at: 1 }).outbox_only, true);
});

test("deleting a box calls the server and leaves its items unboxed in both adapters", async () => {
  const calls = [];
  const api = createTauriAdapter(async (command, args) => {
    calls.push([command, args]);
    if (command === "fetch_items") return { items: [{ id: "one", box_id: "box", disposition: "undecided", result: null }] };
    if (command === "fetch_photo") throw "missing";
    return null;
  });
  await api.listItems();
  await api.deleteBox("box");
  assert.deepEqual(calls.at(-1), ["server_call", { method: "DELETE", path: "/boxes/box" }]);
  assert.equal((await api.updateItem("one", {})).box_id, null);
  const mock = createMockAdapter("all");
  const [box] = await mock.listBoxes();
  await mock.deleteBox(box.id);
  assert.deepEqual(await mock.listBoxes(), []);
  assert.ok((await mock.listItems()).every((item) => item.box_id == null));
  await assert.rejects(mock.deleteBox(box.id), /not found/);
});
