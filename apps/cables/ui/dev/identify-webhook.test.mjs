import assert from "node:assert/strict";
import { test } from "node:test";
import { openBrowser } from "./browser-harness.mjs";

test("Identify now appears only when the server has a webhook, and only for a queued item", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=identifying");
  await b.contains("main", "Unknown");
  await b.evaluate(`document.querySelector('main .cables-row[data-open]').click()`);
  await b.contains("main", "Identification");
  assert.equal(await b.evaluate(`[...document.querySelectorAll("main button")].some(x => x.textContent === "Identify now")`), false, "no webhook, no button");
  assert.deepEqual(b.exceptions, []);
});

test("Identify now asks the server and says so", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=identifying&webhook=on");
  await b.contains("main", "Waiting for identification");
  await b.evaluate(`document.querySelector('main .cables-row[data-open]').click()`);
  await b.contains("main", "Identify now");
  await b.evaluate(`[...document.querySelectorAll("main button")].find(x => x.textContent === "Identify now").click()`);
  await b.contains("main", "Asked the agent to start");
  assert.deepEqual(b.exceptions, []);
});

test("settings offers the automatic switch only when the server has a webhook, and it sticks", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=all");
  await b.contains("main", "HDMI cable");
  await b.click('[data-open="settings"]');
  await b.contains("main", "no identification webhook");
  assert.equal(await b.evaluate(`!!document.getElementById("auto-identify")`), false);

  await b.navigate("/?fixture=all&webhook=on");
  await b.contains("main", "HDMI cable");
  await b.click('[data-open="settings"]');
  await b.contains("main", "Identify new photos automatically");
  await b.evaluate(`document.getElementById("auto-identify").click()`);
  await b.evaluate(`new Promise(r => setTimeout(r, 100))`);
  assert.equal(await b.evaluate(`document.getElementById("auto-identify").checked`), true);
  assert.deepEqual(b.exceptions, []);
});
