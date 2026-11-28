import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { openBrowser } from './browser-harness.mjs';

test('search and create manual items at mobile sizes and themes', async t => {
  const b = await openBrowser(t);
  for (const folder of ['search', 'manual']) await mkdir(fileURLToPath(new URL(`../../../../docs/design/screens/${folder}/`, import.meta.url)), { recursive: true });
  for (const [width, height] of [[360, 800], [412, 915]]) for (const theme of ['light', 'dark']) {
    await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
    await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
    await b.navigate('/?fixture=all'); await b.contains('main', 'HDMI cable');
    await b.evaluate(`{let e = document.querySelector('#search-items'); e.value = 'HDMI'; e.dispatchEvent(new Event('input', {bubbles:true}));}`);
    await b.contains('main', '1 result'); await b.contains('main', 'In box Desk cables');
    let shot = await b.send('Page.captureScreenshot', {format:'png'});
    await writeFile(resolve(fileURLToPath(new URL('../../../../docs/design/screens/search/', import.meta.url)), `items-${width}x${height}-${theme}.png`), Buffer.from(shot.data, 'base64'));
    await b.click('[data-clear-search]'); await b.contains('main', 'USB-C cable');
    await b.click('[data-open="manual"]'); await b.view('Cable details');
    await b.evaluate(`document.querySelector('#item-name').value = 'Handmade cable'; document.querySelector('#item-name').dispatchEvent(new Event('input', {bubbles:true}));`);
    shot = await b.send('Page.captureScreenshot', {format:'png'});
    await writeFile(resolve(fileURLToPath(new URL('../../../../docs/design/screens/manual/', import.meta.url)), `form-${width}x${height}-${theme}.png`), Buffer.from(shot.data, 'base64'));
    await b.click('button[type="submit"]'); await b.view('Items'); await b.contains('main', 'Handmade cable');
    await b.evaluate(`Array.from(document.querySelectorAll('[data-open="item"]')).find(e => e.textContent.includes('Handmade cable')).click()`);
    await b.contains('main', 'This item has no photo'); await b.contains('main', 'Draft');
    await b.evaluate(`document.documentElement.style.fontSize = '200%'`);
    assert.equal(await b.evaluate('document.documentElement.scrollWidth'), width);
    assert.ok(await b.evaluate(`Array.from(document.querySelectorAll('button')).filter(e=>e.getBoundingClientRect().width).every(e=>{const r=e.getBoundingClientRect(); return r.width>=48 && r.height>=48})`));
  }
  assert.deepEqual(b.exceptions, []);
});
test('offline search filters cached items after debounce and clears', async t => {
  const b = await openBrowser(t);
  await b.navigate('/?fixture=offline'); await b.contains('main', 'Unknown cable');
  await b.evaluate(`{const e = document.querySelector('#search-items'); e.value = 'missing'; e.dispatchEvent(new Event('input', {bubbles:true}));}`);
  assert.equal(await b.evaluate(`document.querySelector('main').textContent.includes('No matching items')`), false);
  await b.contains('main', 'No results for'); await b.contains('main', 'Searching items already on this phone');
  await b.click('[data-clear-search]'); await b.contains('main', 'Unknown cable');
});
test('manual creation guards Back and boxes search can be cleared', async t => {
  const b = await openBrowser(t);
  await b.navigate('/?fixture=all'); await b.contains('main', 'HDMI cable');
  await b.click('[data-open="manual"]'); await b.view('Cable details');
  await b.evaluate(`window.confirm = () => { window.asked = true; return false; }; const e = document.querySelector('#item-name'); e.value = 'Unsaved'; e.dispatchEvent(new Event('input', {bubbles:true})); history.back();`);
  await b.until(() => b.evaluate('window.asked'), 'discard prompt');
  assert.equal(await b.heading(), 'Cable details');
  await b.evaluate('window.confirm = () => true; history.back()'); await b.view('Items');
  await b.click('[data-tab="boxes"]'); await b.view('Boxes'); await b.contains('main', 'Desk cables');
  await b.evaluate(`{const e = document.querySelector('#search-boxes'); e.value = 'absent'; e.dispatchEvent(new Event('input', {bubbles:true}));}`);
  await b.contains('main', 'No results for'); await b.click('[data-clear-search]'); await b.contains('main', 'Desk cables');
});
