import assert from "node:assert/strict";
import { test } from "node:test";
import { openBrowser } from "./browser-harness.mjs";

const openItem = async (b) => {
  await b.navigate("/?fixture=all");
  await b.contains("main", "HDMI cable");
  const id = await b.evaluate(`document.querySelector('[data-open="item"]').dataset.id`);
  await b.click('[data-open="item"]');
  await b.view("Item details");
  return id;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const answer = (b, value) => b.evaluate(`window.__asked = 0; window.confirm = () => { window.__asked++; return ${value}; }`);
const listed = (b, id) => b.evaluate(`Boolean(document.querySelector('main [data-id="${id}"]'))`);

const undoBar = (b) => b.evaluate(`document.querySelector(".undo-bar")?.textContent ?? ""`);
const shortUndo = (b, ms = 600) => b.evaluate(`window.CABLES_UNDO_MS = ${ms}`);

test("deleting an item hides it with an Undo bar, and Undo brings it back", async (t) => {
  const b = await openBrowser(t);
  const id = await openItem(b);
  await b.contains("main", "Delete item");
  await shortUndo(b, 60000);
  await b.click("[data-delete-item]");
  await b.view("Items");
  assert.equal(await listed(b, id), false, "gone from the list at once");
  assert.match(await undoBar(b), /^Deleted item/);
  await b.click(".undo-bar button");
  await b.until(() => listed(b, id), "the item is back");
  assert.equal(await undoBar(b), "", "the bar is gone");
  assert.deepEqual(b.exceptions, [], "no page errors");
});

test("without Undo the item is deleted on the server when the bar times out", async (t) => {
  const b = await openBrowser(t);
  const id = await openItem(b);
  await shortUndo(b);
  await b.click("[data-delete-item]");
  await b.view("Items");
  await b.until(async () => (await undoBar(b)) === "", "the bar timed out");
  await wait(300);
  assert.equal(await listed(b, id), false, "still gone after the server was told");
  assert.deepEqual(b.exceptions, [], "no page errors");
});

test("the review screen can delete the item too", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=needs_review");
  await b.contains("main", "USB-C cable");
  const id = await b.evaluate(`document.querySelector('[data-open="review"]').dataset.id`);
  await b.click('[data-open="review"]');
  await b.view("Review item");
  await b.contains("main", "Delete item");
  await shortUndo(b);
  await b.click("[data-delete-item]");
  await b.view("Items");
  await b.contains("main", "No items yet");
  assert.equal(await listed(b, id), false, "the deleted item is gone from the list");
  assert.deepEqual(b.exceptions, [], "no page errors");
});

const rowBox = (b, id) => b.evaluate(`(() => { const r = document.querySelector('main .cables-row[data-id="${id}"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; })()`);
const mouse = (b, type, x, y) => b.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
const ids = (b) => b.evaluate(`[...document.querySelectorAll('main .cables-row[data-deletable]')].map(r => r.dataset.id)`);

test("long press selects, tapping adds more, and Delete removes them all", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=all");
  await b.contains("main", "HDMI cable");
  const [first, second, third] = await ids(b);
  const at = await rowBox(b, first);
  await mouse(b, "mousePressed", at.x, at.y); await wait(650); await mouse(b, "mouseReleased", at.x, at.y);
  await b.contains("main", "1 selected");
  assert.equal(await b.heading(), "Items", "the long press did not open the item");
  await wait(450);
  await b.click(`.cables-row[data-id="${second}"]`);
  await b.contains("main", "2 selected");
  assert.equal(await b.heading(), "Items", "a tap in selection mode selects instead of opening");
  await b.click(`.cables-row[data-id="${second}"]`);
  await b.contains("main", "1 selected");
  await b.click(`.cables-row[data-id="${third}"]`);
  await b.contains("main", "2 selected");
  await shortUndo(b);
  await b.click("[data-delete-selected]");
  await b.until(async () => !(await ids(b)).includes(first) && !(await ids(b)).includes(third), "both gone");
  assert.ok((await ids(b)).includes(second), "the unselected item stays");
  assert.equal(await b.evaluate(`Boolean(document.querySelector(".selection-bar"))`), false, "selection mode ended");
  assert.deepEqual(b.exceptions, []);
});

test("Cancel and the Select button leave selection mode without deleting", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=all");
  await b.contains("main", "HDMI cable");
  const before = await ids(b);
  await b.click("[data-toggle-select]");
  await b.contains("main", "Tap to select");
  await b.click(`.cables-row[data-id="${before[0]}"]`);
  await b.contains("main", "1 selected");
  await b.click("[data-cancel-select]");
  await b.until(async () => !(await b.evaluate(`Boolean(document.querySelector(".selection-bar"))`)), "bar gone");
  assert.deepEqual(await ids(b), before);
});

test("swiping a row left past the threshold deletes it, a short swipe does not", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=all");
  await b.contains("main", "HDMI cable");
  await shortUndo(b, 60000);
  const [first, second] = await ids(b);
  const short = await rowBox(b, first);
  await mouse(b, "mousePressed", short.x, short.y);
  for (const dx of [20, 40, 60]) await mouse(b, "mouseMoved", short.x - dx, short.y);
  await mouse(b, "mouseReleased", short.x - 60, short.y);
  await wait(300);
  assert.ok((await ids(b)).includes(first), "a short swipe keeps the item");
  assert.equal(await b.heading(), "Items", "and does not open it");
  const far = await rowBox(b, second);
  await mouse(b, "mousePressed", far.x, far.y);
  for (const dx of [30, 80, 140, 200]) await mouse(b, "mouseMoved", far.x - dx, far.y);
  await mouse(b, "mouseReleased", far.x - 200, far.y);
  await b.until(async () => !(await ids(b)).includes(second), "swiped item removed");
  assert.ok((await ids(b)).includes(first));
  assert.deepEqual(b.exceptions, []);
});

test("a box can be deleted from its page; its items stay and are unboxed", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=all");
  await b.contains("main", "HDMI cable");
  await b.click('[data-tab="boxes"]');
  await b.view("Boxes");
  await b.contains("main", "Desk cables");
  await b.click('[data-open="box"]');
  await b.view("Box details");
  await b.contains("main", "HDMI cable");
  await b.evaluate("window.confirm = (text) => { window.__asked = text; return false; }");
  await b.click("[data-delete-box]");
  assert.match(await b.evaluate("window.__asked"), /Delete Desk cables\? Its 1 item stays/);
  assert.equal(await b.heading(), "Box details", "declining keeps the box");
  await b.evaluate("window.confirm = () => true");
  await b.click("[data-delete-box]");
  await b.view("Boxes");
  await b.contains("main", "No boxes yet");
  await b.click('[data-tab="items"]');
  await b.view("Items");
  await b.contains("main", "HDMI cable");
  await b.contains("main", "Not in a box");
  assert.deepEqual(b.exceptions, []);
});

test("boxes can be selected with a long press and deleted together, or swiped away", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=all");
  await b.contains("main", "HDMI cable");
  await b.click('[data-tab="boxes"]');
  await b.view("Boxes");
  await b.contains("main", "Desk cables");
  const id = await b.evaluate(`document.querySelector('[data-open="box"]').dataset.id`);
  const at = await rowBox(b, id);
  await mouse(b, "mousePressed", at.x, at.y); await wait(650); await mouse(b, "mouseReleased", at.x, at.y);
  await b.contains("main", "1 selected");
  assert.equal(await b.heading(), "Boxes", "the long press did not open the box");
  await wait(450);
  await b.click("[data-cancel-select]");
  await b.until(async () => !(await b.evaluate(`Boolean(document.querySelector(".selection-bar"))`)), "bar gone");
  await b.evaluate("window.confirm = (text) => { window.__asked = text; return true; }");
  const row = await rowBox(b, id);
  await mouse(b, "mousePressed", row.x, row.y);
  for (const dx of [30, 80, 140, 200]) await mouse(b, "mouseMoved", row.x - dx, row.y);
  await mouse(b, "mouseReleased", row.x - 200, row.y);
  await b.contains("main", "No boxes yet");
  assert.match(await b.evaluate("window.__asked"), /Delete Desk cables\?/);
  assert.deepEqual(b.exceptions, []);
});
