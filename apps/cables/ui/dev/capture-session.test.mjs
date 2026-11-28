import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCaptureSession } from '../screens/capture.mjs';

test('capture saves each image, reports errors and retries, and uploads after saving', async () => {
  const calls = []; let fail = true;
  const api = { async savePhoto(file) { calls.push(file.name); if (file.name === 'bad.png' && fail) throw Error('disk full'); return { id: file.name, state: 'queued' }; }, async flushOutbox() { calls.push('flush'); return { uploaded: 1, failed: 0, remaining: 0 }; } };
  const session = createCaptureSession(api, { refresh: async () => {}, canUpload: () => true, makeUrl: f => `blob:${f.name}` });
  await session.select([]); assert.match(session.message, /No photo/);
  await session.select([{ name: 'text', type: 'text/plain', size: 1 }]); assert.match(session.message, /not an image/);
  await session.select([{ name: 'one.png', type: 'image/png', size: 13000000 }, { name: 'bad.png', type: 'image/png', size: 1 }]);
  assert.match(session.message, /12 MB/); assert.match(session.message, /disk full/); assert.equal(session.photos.length, 1);
  await session.upload(); fail = false; await session.retry(); await session.upload(); assert.equal(session.photos.length, 2); assert.deepEqual(calls, ['one.png', 'bad.png', 'flush', 'flush', 'bad.png', 'flush', 'flush']);
});
