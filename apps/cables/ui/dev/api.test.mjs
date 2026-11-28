import assert from "node:assert/strict";
import { test } from "node:test";
import { createTauriAdapter, itemDisplayStatus, itemFromOutbox } from "../api.mjs";
import { createMockAdapter } from "./mock-core.mjs";

test("both adapters expose the same operations and native stubs reject without invoking", async () => {
  const native = createTauriAdapter(() => assert.fail("no native command exists"));
  const mock = createMockAdapter("all");
  assert.deepEqual(Object.keys(native).sort(), Object.keys(mock).sort());
  for (const method of ["listItems", "getIdentification", "listBoxes", "createItem", "updateItem", "createBox"]) {
    await assert.rejects(native[method](), { code: "NOT_IMPLEMENTED", message: new RegExp(method) });
  }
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
  result.connectors.length = 0;
  box.item_ids.length = 0;
  assert.ok((await mock.listItems())[0].photos.length);
  assert.ok((await mock.getIdentification(review.id)).connectors.length);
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
    id: "local-photo", created_at: "2026-11-27T09:00:00.000Z", photos: [], status: "draft", disposition: "undecided",
  });
  assert.equal(itemDisplayStatus(item, record), "uploaded");
});

test("an unconfirmed outbox record takes precedence over a server item status", () => {
  const item = { status: "identifying" };
  assert.equal(itemDisplayStatus(item, { state: "queued" }), "queued");
  assert.equal(itemDisplayStatus(item, { state: "failed" }), "failed");
  assert.equal(itemDisplayStatus(item, { state: "uploaded" }), "identifying");
});
