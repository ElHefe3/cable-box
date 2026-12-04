import assert from "node:assert/strict";
import { test } from "node:test";
import { openBrowser, until } from "./browser-harness.mjs";

test("a new photo is shown as the original at once, then swapped for a small copy", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=all");
  await b.contains("main", "USB-C cable");
  const events = await b.evaluate(`(async () => {
    const { createTauriAdapter } = await import("/api.mjs");
    const canvas = document.createElement("canvas"); canvas.width = 1200; canvas.height = 800; canvas.getContext("2d").fillRect(0, 0, 1200, 800);
    const file = new File([await new Promise(r => canvas.toBlob(r, "image/png"))], "big.png", { type: "image/png" });
    const adapter = createTauriAdapter(async (command) => command === "save_photo" ? { id: "new-1", state: "queued", server_id: null } : []);
    const seen = [];
    adapter.onPhoto((id, state) => seen.push({ id, hasUrl: Boolean(state.url), hasThumb: Boolean(state.thumb) }));
    await adapter.savePhoto(file);
    for (let i = 0; i < 50 && !adapter.photoOf("new-1")?.thumb; i++) await new Promise(r => setTimeout(r, 50));
    const small = await createImageBitmap(await (await fetch(adapter.photoOf("new-1").thumb)).blob());
    return { seen, width: small.width, height: small.height };
  })()`);
  assert.deepEqual(events.seen[0], { id: "new-1", hasUrl: true, hasThumb: false }, "the original comes first");
  assert.equal(events.seen.at(-1).hasThumb, true, "the small copy follows");
  assert.deepEqual([events.width, events.height], [320, 213], "the copy is 320 wide and keeps the shape");
  assert.deepEqual(b.exceptions, []);
});

test("the item list swaps each original for its small copy as it is made", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=all");
  await b.contains("main", "USB-C cable");
  await until(() => b.evaluate(`[...document.querySelectorAll("main img.thumb")].length > 0 && [...document.querySelectorAll("main img.thumb")].every(i => !i.hasAttribute("data-needs-thumb"))`), "every picture got its small copy");
  const sizes = await b.evaluate(`Promise.all([...document.querySelectorAll("main img.thumb")].map(async i => { await i.decode(); return Math.max(i.naturalWidth, i.naturalHeight); }))`);
  assert.ok(sizes.length > 0 && sizes.every(size => size <= 320), `the list shows small copies, got ${sizes}`);
  assert.deepEqual(b.exceptions, []);
});
