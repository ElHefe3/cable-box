import assert from "node:assert/strict";
import { test } from "node:test";
import { openBrowser, until } from "./browser-harness.mjs";

async function open(t) {
  const b = await openBrowser(t);
  await b.send("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
  await b.navigate("/?fixture=many");
  await b.contains("main", "Cable 1");
  const rows = () => b.evaluate(`document.querySelectorAll("main .cables-row").length`);
  const results = () => b.evaluate(`(() => { const p = document.querySelector('p.cables-muted[role="status"]'); const n = p ? parseInt(p.textContent, 10) : NaN; return Number.isNaN(n) ? null : n; })()`);
  const more = () => b.evaluate(`Boolean(document.querySelector("[data-load-more]"))`);
  const toBottom = () => b.evaluate(`document.querySelector("main").scrollTop = document.querySelector("main").scrollHeight`);
  const settle = async () => { let last = -1; for (let i = 0; i < 40; i++) { const now = await rows(); if (now === last) return now; last = now; await new Promise(r => setTimeout(r, 150)); } return last; };
  return { b, rows, results, more, toBottom, settle };
}

test("only a page is drawn at first, more arrives before the end is reached, and all of it can be reached", async (t) => {
  const { b, rows, results, more, settle } = await open(t);
  assert.equal(await results(), 120);
  assert.equal(await rows(), 30, "the first page");
  assert.equal(await more(), true);
  // Far from the end: nothing more is drawn. Within about two screens of the end: the next page is drawn already.
  await b.evaluate(`document.querySelector("main").scrollTop = 300`);
  await new Promise(r => setTimeout(r, 400));
  assert.equal(await rows(), 30, "no loading while the end is more than two screens away");
  await b.evaluate(`(() => { const main = document.querySelector("main"); const marker = document.querySelector("[data-load-more]"); main.scrollTop += marker.getBoundingClientRect().top - main.getBoundingClientRect().bottom - main.clientHeight * 1.5; })()`);
  await until(async () => (await rows()) > 30, "the next page loads while the end is still off screen");
  const stillOffScreen = await b.evaluate(`(() => { const main = document.querySelector("main"); const last = [...document.querySelectorAll("main .cables-row")].at(-1); return last.getBoundingClientRect().top > main.getBoundingClientRect().bottom; })()`);
  assert.equal(stillOffScreen, true, "the new rows were ready before they were seen");
  for (let i = 0; i < 12 && (await more()); i++) { await b.evaluate(`document.querySelector("main").scrollTop = document.querySelector("main").scrollHeight`); await settle(); }
  assert.equal(await rows(), 120);
  assert.equal(await more(), false, "no marker once everything is drawn");
  assert.deepEqual(b.exceptions, []);
});

test("filters and search start again from the first page and give exact results", async (t) => {
  const { b, rows, results, more, settle } = await open(t);
  const tap = async quick => { await b.click(`[data-quick="${quick}"]`); await settle(); };
  // Scroll deep first, so there is a lot drawn and a scroll position to lose.
  for (let i = 0; i < 3; i++) { await b.evaluate(`document.querySelector("main").scrollTop = document.querySelector("main").scrollHeight`); await settle(); }
  assert.ok((await rows()) > 60);
  await tap("disposition:keep");
  assert.equal(await results(), 30);
  assert.equal(await rows(), 30);
  assert.equal(await b.evaluate(`document.querySelector("main").scrollTop`), 0, "back at the top");
  assert.equal(await more(), false, "30 results fit in one page");
  await tap("boxId:none");
  assert.equal(await results(), 20, "keep and not in a box together: multiples of 4 that are not multiples of 3");
  assert.equal(await rows(), 20);
  await tap("disposition:keep");
  assert.equal(await results(), 80, "only not in a box");
  assert.equal(await rows(), 30, "a long filtered list is paged too");
  assert.equal(await more(), true);
  for (let i = 0; i < 6 && (await more()); i++) { await b.evaluate(`document.querySelector("main").scrollTop = document.querySelector("main").scrollHeight`); await settle(); }
  assert.equal(await rows(), 80, "every match can be reached");
  await tap("boxId:none");
  assert.equal(await results(), 120);
  assert.equal(await rows(), 30, "clearing a filter returns to the first page");
  // Search: Cable 1, Cable 10-19 and Cable 100-120 is 32 items, and it pages.
  await b.evaluate(`{ const e = document.querySelector("#search-items"); e.value = "Cable 1"; e.dispatchEvent(new Event("input", { bubbles: true })); }`);
  await until(async () => (await results()) === 32, "search finds all 32");
  await settle();
  assert.equal(await rows(), 30);
  await b.evaluate(`document.querySelector("main").scrollTop = document.querySelector("main").scrollHeight`);
  await until(async () => (await rows()) === 32, "the last match is reached");
  assert.deepEqual(b.exceptions, []);
});

test("photos load for the rows drawn, not for the whole inventory, and the loading animation plays", async (t) => {
  const { b, settle } = await open(t);
  await settle();
  await until(() => b.evaluate(`document.querySelectorAll("main img.thumb:not([data-needs-thumb])").length > 5`), "the first rows get their small copies");
  const far = await b.evaluate(`(async () => { const { api } = await import("/dev/browser-api.mjs"); return api.photoOf("00000000-0000-4000-8000-9" + String(120).padStart(11, "0")); })()`);
  assert.equal(far, null, "a row far down the list has not been fetched");
  const art = await b.evaluate(`(() => { const art = document.querySelector("[data-loader]"); return art ? art.querySelectorAll("svg path").length : -1; })()`);
  assert.ok(art >= 3, `the loading animation is drawn (found ${art} shapes)`);
  assert.deepEqual(b.exceptions, []);
});
