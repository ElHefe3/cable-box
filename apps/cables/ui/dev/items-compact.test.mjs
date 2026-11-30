import assert from "node:assert/strict";
import { test } from "node:test";
import { openBrowser } from "./browser-harness.mjs";

test("compact items controls and visible rows", async t => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=all"); await b.contains("main", "HDMI cable");
  assert.equal(await b.evaluate(`document.querySelector('[data-toggle-filters]')?.getAttribute('aria-expanded')`), 'false');
  assert.equal(await b.evaluate(`document.querySelector('[data-clear-search]').hidden`), true);
  const rows = await b.evaluate(`(() => { const main = document.querySelector('main').getBoundingClientRect(); return [...document.querySelectorAll('main .cables-row')].filter(e => { const r = e.getBoundingClientRect(); return r.top >= main.top && r.bottom <= main.bottom; }).length; })()`);
  assert.ok(rows >= 3, `only ${rows} complete rows visible`);
  await b.click('[data-toggle-filters]');
  assert.equal(await b.evaluate(`document.querySelector('[data-toggle-filters]').getAttribute('aria-expanded')`), 'true');
  await b.evaluate(`document.querySelector('#filter-disposition').value='keep'; document.querySelector('#filter-disposition').dispatchEvent(new Event('change', {bubbles:true}))`);
  assert.equal(await b.evaluate(`document.querySelector('[data-toggle-filters]').getAttribute('aria-label')`), 'Filters (1)');
  assert.equal(await b.evaluate(`document.querySelector('[data-toggle-filters]').getAttribute('aria-expanded')`), 'true');
  await b.click('[data-toggle-filters]');
  await b.contains('main', 'Keep');
  await b.click('[data-toggle-filters]');
  await b.evaluate(`document.documentElement.style.fontSize = '200%'`);
  assert.equal(await b.evaluate('document.documentElement.scrollWidth'), 360);
  assert.ok(await b.evaluate(`Array.from(document.querySelectorAll('button, select, input')).filter(e => e.getBoundingClientRect().width).every(e => { const r=e.getBoundingClientRect(); return r.width>=48 && r.height>=48; })`));
  assert.deepEqual(b.exceptions, []);
});
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

test("compact items states at mobile sizes and themes", async t => {
  const b = await openBrowser(t);
  const folder = fileURLToPath(new URL("../../../../docs/design/screens/items-compact/", import.meta.url));
  await mkdir(folder, { recursive: true });
  for (const [width, height] of [[360, 800], [412, 915]]) for (const theme of ["light", "dark"]) {
    await b.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true });
    await b.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme }] });
    await b.navigate("/?fixture=all"); await b.contains("main", "HDMI cable");
    const shot = async name => {
      assert.equal(await b.evaluate('document.documentElement.scrollWidth'), width);
      assert.ok(await b.evaluate(`Array.from(document.querySelectorAll('button, select, input')).filter(e => e.getBoundingClientRect().width).every(e => { const r=e.getBoundingClientRect(); return r.width>=48 && r.height>=48; })`));
      await new Promise(done => setTimeout(done, 500)); // let the page fade-in finish
      const { data } = await b.send("Page.captureScreenshot", { format: "png" });
      await writeFile(resolve(folder, `${name}-${width}x${height}-${theme}.png`), Buffer.from(data, "base64"));
    };
    await shot("collapsed");
    await b.click('[data-toggle-filters]'); await shot("filters-open");
    await b.click('[data-toggle-filters]');
    await b.evaluate(`{ const e=document.querySelector('#search-items'); e.value='HDMI'; e.dispatchEvent(new Event('input', {bubbles:true})); }`);
    await b.contains('main', '1 result'); await shot("search");
    await b.evaluate(`{ const e=document.querySelector('#search-items'); e.value='missing'; e.dispatchEvent(new Event('input', {bubbles:true})); }`);
    await b.contains('main', 'No results for'); await shot("no-results");
  }
  assert.deepEqual(b.exceptions, []);
});
