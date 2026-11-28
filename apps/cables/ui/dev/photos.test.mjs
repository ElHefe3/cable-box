import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTauriAdapter } from '../api.mjs';

test('photo retries retain their key and successful attempts get a new one', async () => {
  const calls = []; let error = 'network unavailable';
  const api = createTauriAdapter(async (command, args) => {
    assert.equal(command, 'add_item_photo'); calls.push(args);
    if (error) throw error;
    return { id: 'photo', sha256: 'hash' };
  });
  const file = new File(['abc'], 'photo.jpg', { type: 'image/jpeg' });
  await assert.rejects(api.addItemPhoto('item', file), /network unavailable/);
  error = 'server rejected photo';
  await assert.rejects(api.addItemPhoto('item', file), /server rejected photo/);
  error = null;
  assert.equal((await api.addItemPhoto('item', file)).id, 'photo');
  assert.equal(calls[0].idempotencyKey, calls[1].idempotencyKey);
  assert.equal(calls[1].idempotencyKey, calls[2].idempotencyKey);
  assert.deepEqual([calls[0].itemId, calls[0].contentType, calls[0].dataBase64], ['item', 'image/jpeg', 'YWJj']);
  await api.addItemPhoto('item', file);
  assert.notEqual(calls[2].idempotencyKey, calls[3].idempotencyKey);
});

test('extra photos load on demand and failures do not hide the item', async () => {
  const calls = [];
  const api = createTauriAdapter(async (command, args) => {
    calls.push(command);
    if (command === 'fetch_items') return { items: [{ id: 'i', extra_photo_ids: ['ok', 'bad'] }] };
    if (command === 'fetch_photo') throw 'missing';
    if (args.photoId === 'bad') throw 'missing';
    return { content_type: 'image/jpeg', data_base64: 'YQ==' };
  });
  const [item] = await api.listItems();
  assert.equal(calls.includes('fetch_extra_photo'), false);
  const loaded = await api.loadItemPhotos(item.id);
  assert.deepEqual(loaded.photos.map(photo => photo.id), ['ok']);
});
