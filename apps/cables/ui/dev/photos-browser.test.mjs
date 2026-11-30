import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { openBrowser } from './browser-harness.mjs';

test('add a photo to the same item and view it at both sizes and themes', async t => {
  const browser = await openBrowser(t);
  const folder = fileURLToPath(new URL('../../../../docs/design/screens/photos/', import.meta.url));
  await mkdir(folder, { recursive: true });
  for (const [width, height] of [[360, 800], [412, 915]]) for (const theme of ['light', 'dark']) {
    await browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
    await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
    await browser.navigate('/?fixture=review_human');
    await browser.contains('main', 'Unknown item');
    await browser.click('[data-open="review"]');
    await browser.view('Review item');
    await browser.contains('main', 'The agent will look again');
    assert.equal(await browser.evaluate(`document.querySelectorAll('.photo-add').length`), 1, 'one add tile');
    await browser.evaluate(`document.querySelector('.photo-add').click()`);
    assert.equal(await browser.evaluate(`document.querySelectorAll('.capture-menu [role=menuitem]').length`), 2, 'the tile opens the gallery / camera menu');
    assert.equal(await browser.evaluate(`document.querySelector('body > input[type=file]:not([capture])').accept`), 'image/*');
    const { root } = await browser.send('DOM.getDocument');
    const { nodeId } = await browser.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'body > input[type=file]:not([capture])' });
    await browser.send('DOM.setFileInputFiles', { nodeId, files: [fileURLToPath(new URL('./cable.svg', import.meta.url))] });
    await browser.contains('.photo-section', 'Photo added.');
    assert.equal(await browser.evaluate(`document.querySelectorAll('.photo-thumb').length`), 2);
    assert.equal(await browser.evaluate('document.documentElement.scrollWidth'), width);
    assert.ok(await browser.evaluate(`Array.from(document.querySelectorAll('.photo-section button')).every(b => { const r = b.getBoundingClientRect(); return r.width >= 48 && r.height >= 48; })`));
    await browser.evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
    await browser.evaluate(`document.querySelector('.photo-section').scrollIntoView({block:'start'})`);
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(resolve(folder, `review-${width}x${height}-${theme}.png`), Buffer.from(data, 'base64'));
    await browser.click('.photo-strip .photo-thumb:nth-child(2)');
    assert.equal(await browser.evaluate('document.querySelector("dialog").open'), true);
    await browser.click('dialog button');
  }
  await browser.evaluate(`document.documentElement.style.fontSize = '200%'`);
  assert.equal(await browser.evaluate('document.documentElement.scrollWidth'), 412);
  assert.ok(await browser.evaluate(`Array.from(document.querySelectorAll('.photo-section button')).every(b => { const r = b.getBoundingClientRect(); return r.width >= 48 && r.height >= 48; })`));
  await browser.evaluate(`{ const input = document.querySelector('body > input[type=file]:not([capture])'); const data = new DataTransfer(); data.items.add(new File([new Uint8Array(12 * 1024 * 1024 + 1)], 'large.jpg', {type:'image/jpeg'})); input.files = data.files; input.dispatchEvent(new Event('change', {bubbles:true})); }`);
  await browser.contains('.photo-section', 'over 12 MB');
  await browser.contains('.photo-section', 'Photo added.');
  assert.deepEqual(browser.exceptions, []);
});
