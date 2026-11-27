import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { itemDisplayStatus } from "../api.mjs";
import { createMockAdapter } from "./mock-core.mjs";
import { createDevServer } from "./serve.mjs";

test("selects all six sample statuses or an individual scenario", async () => {
  const all = createMockAdapter();
  const [items, outbox] = await Promise.all([all.listItems(), all.listOutbox()]);
  assert.deepEqual(items.map((item) => itemDisplayStatus(item, outbox.find(({ id }) => id === item.id))), [
    "queued", "uploading", "failed", "identifying", "needs_review", "confirmed",
  ]);
  assert.ok(items.every(({ photos }) => photos[0].url.endsWith(".svg")));
  assert.equal(items.find(({ status }) => status === "confirmed").disposition, "keep");
  assert.deepEqual(outbox.map(({ state }) => state), [
    "queued", "queued", "failed", "uploaded", "uploaded", "uploaded",
  ]);
  assert.equal((await all.appInfo()).outbox_count, items.length);
  assert.deepEqual((await createMockAdapter("needs_review").listItems()).map(({ status }) => status), ["needs_review"]);
  assert.deepEqual(await createMockAdapter("empty").listItems(), []);
  assert.deepEqual(await createMockAdapter("unrecognized").listItems(), items);
});

test("saves a photo and flushes without duplicates", async () => {
  const api = createMockAdapter("empty", {
    now: () => Date.parse("2026-11-27T09:00:00Z"),
    wait: async () => {
      const [record] = await api.listOutbox();
      const [item] = await api.listItems();
      assert.equal(itemDisplayStatus(item, record), "uploading");
      assert.equal(record.state, "queued");
    },
  });
  const file = new File([Uint8Array.of(1, 2, 3)], "caf\u00e9 cable.jpg", { type: "image/jpeg" });
  const saved = await api.savePhoto(file);
  assert.equal(saved.name, "café cable.jpg");
  assert.equal(saved.content_type, "image/jpeg");
  assert.equal(saved.size, 3);
  assert.equal(saved.sha256, "039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81");
  assert.equal(saved.created_at, 1795770000);
  assert.equal(saved.state, "queued");
  assert.equal((await api.appInfo()).outbox_count, 1);
  await assert.rejects(api.flushOutbox("bad", ""), /server URL/);
  assert.equal((await api.listOutbox())[0].state, "queued");

  const flush = () => api.flushOutbox("https://example.invalid", "");
  const reports = await Promise.all([flush(), flush()]);
  assert.deepEqual(reports, [
    { uploaded: 1, failed: 0, remaining: 0 },
    { uploaded: 0, failed: 0, remaining: 0 },
  ]);
  const [uploaded] = await api.listOutbox();
  assert.equal(uploaded.id, saved.id);
  assert.equal(uploaded.state, "uploaded");
  assert.equal(uploaded.attempts, 1);
  assert.ok(uploaded.server_id);
  assert.equal((await api.listItems())[0].status, "identifying");
  assert.equal((await api.getIdentification(saved.id)).status, "claimed");
});

test("keeps failed uploads for retry and returns independent snapshots", async () => {
  const api = createMockAdapter("offline", { wait: async () => {} });
  for (const attempts of [1, 2]) {
    assert.deepEqual(await api.flushOutbox("https://example.invalid", ""), { uploaded: 0, failed: 1, remaining: 1 });
    const [failed] = await api.listOutbox();
    assert.equal(failed.state, "failed");
    assert.equal(failed.attempts, attempts);
    assert.match(failed.last_error, /offline/i);
    failed.state = "uploaded";
  }
  assert.equal((await api.listOutbox())[0].state, "failed");
  assert.equal((await createMockAdapter("offline").listOutbox())[0].state, "queued");
});

test("serves the existing app with a browser bootstrap and local fixture assets", async (t) => {
  const server = createDevServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const path of ["/?fixture=empty", "/index.html?fixture=failed"]) {
    const app = await fetch(base + path);
    assert.equal(app.status, 200);
    const html = await app.text();
    assert.match(html, /<main aria-labelledby="title">/);
    assert.match(html, /type="module" src="dev\/capture.mjs"/);
    assert.doesNotMatch(html, /src="tauri.mjs"/);
  }
  for (const [path, type] of [
    ["/dev/fixtures.html?fixture=needs_review", "text/html"],
    ["/dev/capture.mjs", "text/javascript"],
    ["/dev/cable.svg", "image/svg+xml"],
    ["/css/tokens.css", "text/css"],
  ]) {
    const asset = await fetch(base + path);
    assert.equal(asset.status, 200);
    assert.ok(asset.headers.get("content-type").startsWith(type));
    await asset.text();
  }
  const missing = await fetch(base + "/..%2f..%2fREADME.md");
  assert.equal(missing.status, 404);
  await missing.text();
});
