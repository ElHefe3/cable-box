import assert from "node:assert/strict";
import { test } from "node:test";
import { openBrowser } from "./browser-harness.mjs";

// System Back (history back, the hardware or gesture Back on Android) must not silently throw away
// edits. The header arrow already asked; the system Back did not.
async function openEditor(b) {
  await b.navigate("/?fixture=all");
  await b.contains("main", "USB-C cable");
  await b.click('[data-open="item"]');
  await b.view("Item details");
  await b.click('[data-open="manual"]');
  await b.view("Cable details");
}

const type = (b, value) => b.evaluate(
  `(() => { const input = document.querySelector('#item-name'); input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const answerConfirm = (b, answer) => b.evaluate(`window.__asked = 0; window.confirm = () => { window.__asked++; return ${answer}; }`);

test("system Back with unsaved edits asks first and keeps the editor when declined", async (t) => {
  const b = await openBrowser(t);
  await openEditor(b);
  await answerConfirm(b, false);
  await type(b, "Changed name");
  await b.evaluate("history.back()");
  await b.until(async () => (await b.evaluate("window.__asked")) === 1, "the discard prompt");
  assert.equal(await b.heading(), "Cable details", "still in the editor");
  assert.equal(await b.evaluate(`document.querySelector('#item-name').value`), "Changed name", "edit kept");
  // The history entry was put back, so another Back asks again instead of leaving.
  await b.evaluate("history.back()");
  await b.until(async () => (await b.evaluate("window.__asked")) === 2, "the second prompt");
  assert.equal(await b.heading(), "Cable details");
});

test("system Back leaves the editor when the person agrees to discard", async (t) => {
  const b = await openBrowser(t);
  await openEditor(b);
  await answerConfirm(b, true);
  await type(b, "Changed name");
  await b.evaluate("history.back()");
  await b.view("Item details");
  assert.equal(await b.evaluate("window.__asked"), 1);
});

test("system Back with no changes leaves at once, with no prompt", async (t) => {
  const b = await openBrowser(t);
  await openEditor(b);
  await answerConfirm(b, false);
  await b.evaluate("history.back()");
  await b.view("Item details");
  assert.equal(await b.evaluate("window.__asked"), 0);
});

test("the header back arrow asks once, not twice", async (t) => {
  const b = await openBrowser(t);
  await openEditor(b);
  await answerConfirm(b, true);
  await type(b, "Changed name");
  await b.click("#back");
  await b.view("Item details");
  assert.equal(await b.evaluate("window.__asked"), 1);
});
