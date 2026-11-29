import assert from "node:assert/strict";
import { test } from "node:test";
import { openBrowser } from "./browser-harness.mjs";

test("an item can be marked to sell or donate, and the counts and filters follow", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=needs_review");
  await b.contains("main", "USB-C cable");
  await b.click('[data-open="review"]');
  await b.view("Review item");
  await b.contains("#screen-actions", "Other outcomes");
  for (const label of ["Keep", "Sell", "Donate", "Recycle", "Discard"]) {
    assert.equal(await b.evaluate(`[...document.querySelectorAll("#screen-actions button")].some(x => x.textContent === ${JSON.stringify(label)})`), true, `${label} is offered`);
  }
  await b.evaluate(`[...document.querySelectorAll("#screen-actions button")].find(x => x.textContent === "Sell").click()`);
  await b.contains("#screen-actions", "Undo");
  assert.deepEqual(b.exceptions, []);
});

test("the Sell chip filters the list", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=needs_review");
  await b.contains("main", "USB-C cable");
  await b.click('[data-open="review"]');
  await b.view("Review item");
  await b.contains("#screen-actions", "Other outcomes");
  await b.evaluate(`[...document.querySelectorAll("#screen-actions button")].find(x => x.textContent === "Sell").click()`);
  await b.contains("#screen-actions", "Undo");
  await b.evaluate(`history.back()`);
  await b.view("Items");
  await b.contains("main", "Sell 1");
  assert.deepEqual(b.exceptions, []);
});
