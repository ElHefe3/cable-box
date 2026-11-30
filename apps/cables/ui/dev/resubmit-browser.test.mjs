import assert from "node:assert/strict";
import { test } from "node:test";
import { openBrowser, until } from "./browser-harness.mjs";

test("identify again opens a hint sheet; the hint is optional and is shown once queued", async (t) => {
  const b = await openBrowser(t);
  await b.send("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
  await b.navigate("/?fixture=review_keep");
  await b.contains("main", "USB-C cable");
  await b.click('[data-open="review"]');
  await b.view("Review item");
  assert.equal(await b.evaluate(`document.querySelectorAll("[data-identify-again]").length`), 1, "a finished identification can be asked again");

  await b.evaluate(`document.querySelector("[data-identify-again]").click()`);
  assert.equal(await b.evaluate(`document.querySelector("dialog.resubmit-dialog[open] textarea").maxLength`), 500, "the hint is limited to what the server accepts");

  // Cancel changes nothing.
  await b.evaluate(`[...document.querySelectorAll(".resubmit-dialog button")].find(x => x.textContent === "Cancel").click()`);
  await until(() => b.evaluate(`!document.querySelector(".resubmit-dialog")`), "the sheet closes");
  assert.equal(await b.evaluate(`document.querySelectorAll("[data-identify-again]").length`), 1);

  // With a hint.
  await b.evaluate(`document.querySelector("[data-identify-again]").click()`);
  await b.evaluate(`{ const t = document.querySelector(".resubmit-dialog textarea"); t.value = "  This is a laptop charger  "; t.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector(".resubmit-dialog form").requestSubmit(); }`);
  await b.contains("#screen-actions", "Identification queued.");
  await b.contains("main", "Your hint: This is a laptop charger");
  assert.equal(await b.evaluate(`document.querySelectorAll("[data-identify-again]").length`), 0, "not while it waits in the queue");
  assert.deepEqual(b.exceptions, []);
});
