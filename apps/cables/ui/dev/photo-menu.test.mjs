import assert from "node:assert/strict";
import { test } from "node:test";
import { openBrowser } from "./browser-harness.mjs";

test("the + tile on the item screen opens the same gallery / camera menu as the dock's camera button", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=needs_review");
  await b.contains("main", "USB-C cable");
  await b.click('[data-open="review"]');
  await b.view("Review item");
  await b.contains("main", "Photos");
  await b.evaluate(`document.querySelector(".photo-add").click()`);
  assert.equal(await b.evaluate(`document.querySelector(".capture-menu").hidden`), false, "menu opens");
  assert.equal(await b.evaluate(`document.querySelectorAll(".capture-menu [role=menuitem]").length`), 2, "gallery and camera");
  await b.evaluate(`document.body.click()`);
  assert.equal(await b.evaluate(`document.querySelector(".capture-menu").hidden`), true, "closes when tapping elsewhere");
  assert.deepEqual(b.exceptions, []);
});
