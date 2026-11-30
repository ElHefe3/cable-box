import assert from "node:assert/strict";
import { test } from "node:test";
import { openBrowser, until } from "./browser-harness.mjs";

test("filter drop-downs open a themed sheet instead of the phone's list, and choosing applies the filter", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=needs_review");
  await b.contains("main", "USB-C cable");
  await b.evaluate(`document.querySelector("[data-toggle-filters]").click()`);
  await b.evaluate(`document.querySelector("#filter-status").closest(".select-host").click()`);
  assert.equal(await b.evaluate(`!!document.querySelector("dialog.select-sheet[open]")`), true, "the sheet opens");
  assert.equal(await b.evaluate(`document.querySelector('.select-sheet [aria-selected="true"]').textContent`), "All statuses");
  await b.evaluate(`[...document.querySelectorAll(".select-sheet__option")].find(x => x.textContent.includes("Needs review")).click()`);
  // The dialog's close event fires on a later task, so the sheet leaves the page a moment after the click.
  await until(() => b.evaluate(`!document.querySelector(".select-sheet")`), "the sheet closes after a choice");
  await until(() => b.evaluate(`document.querySelector("#filter-status").value === "needs_review"`), "the filter is applied");
  assert.deepEqual(b.exceptions, []);
});
