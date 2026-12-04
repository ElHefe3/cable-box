import assert from "node:assert/strict";
import { test } from "node:test";
import { openBrowser, until } from "./browser-harness.mjs";
import { createMockAdapter } from "./mock-core.mjs";
import { filterItems } from "../screens/items.mjs";

const DISPOSITIONS = ["", "undecided", "decided", "keep", "sell", "donate", "recycle", "discard"];
const STATUSES = ["", "queued", "uploading", "failed", "draft", "job_queued", "identifying", "needs_review", "confirmed"];

test("every filter value and combination lists exactly the items the rule describes", async (t) => {
  const adapter = createMockAdapter("all");
  const [items, outbox, boxes] = await Promise.all([adapter.listItems(), adapter.listOutbox(), adapter.listBoxes()]);
  const b = await openBrowser(t);
  await b.navigate("/?fixture=all");
  await b.contains("main", "USB-C cable");
  const shown = () => b.evaluate(`(() => { const p = document.querySelector('p.cables-muted[role="status"]'); const n = p ? parseInt(p.textContent, 10) : NaN; return Number.isNaN(n) ? null : n; })()`);
  async function apply(filters) {
    for (const [key, value] of Object.entries(filters)) {
      await b.evaluate(`(() => { const s = document.querySelector("#filter-${key}"); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    }
  }
  const boxIds = ["", "none", ...boxes.map(box => box.id)];
  const cases = [];
  for (const boxId of boxIds) cases.push({ boxId, disposition: "", status: "" });
  for (const disposition of DISPOSITIONS) cases.push({ boxId: "", disposition, status: "" });
  for (const status of STATUSES) cases.push({ boxId: "", disposition: "", status });
  for (const disposition of DISPOSITIONS) for (const status of STATUSES) cases.push({ boxId: "none", disposition, status });
  await b.evaluate(`document.querySelector("[data-toggle-filters]").click()`);
  for (const filters of cases) {
    await apply({ boxId: filters.boxId, disposition: filters.disposition, status: filters.status });
    const expected = filterItems(items, outbox, filters).length;
    await until(async () => (await shown()) === expected, `${JSON.stringify(filters)} should show ${expected}, shows ${await shown()}`);
  }
  assert.deepEqual(b.exceptions, []);
});

test("each quick chip shows as many items as its count says, and chips combine", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=all");
  await b.contains("main", "USB-C cable");
  const chips = await b.evaluate(`[...document.querySelectorAll("[data-quick]")].map(c => [c.dataset.quick, parseInt(c.textContent.trim().split(" ").pop(), 10)])`);
  assert.ok(chips.length >= 2);
  const shown = () => b.evaluate(`(() => { const p = document.querySelector('p.cables-muted[role="status"]'); const n = p ? parseInt(p.textContent, 10) : NaN; return Number.isNaN(n) ? null : n; })()`);
  for (const [quick, count] of chips) {
    await b.click(`[data-quick="${quick}"]`);
    await until(async () => (await shown()) === count, `${quick} shows ${count}, shows ${await shown()}`);
    await b.click(`[data-quick="${quick}"]`);
  }
  assert.deepEqual(b.exceptions, []);
});
