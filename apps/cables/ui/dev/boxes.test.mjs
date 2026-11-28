import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMockAdapter } from './mock-core.mjs';
import { createBoxes } from '../screens/boxes.mjs';

test('create requires connection; membership can be added, moved and removed', async () => {
  const api = createMockAdapter('all');
  let online = false;
  const boxes = createBoxes(api, () => online);
  await assert.rejects(boxes.create('Offline'), /connection/i);
  assert.equal((await api.listBoxes()).length, 1);
  online = true;
  const created = await boxes.create(' Workshop ');
  assert.equal(created.label, 'Workshop');
  assert.match(created.code, /^BOX-/);
  const item = (await api.listItems())[0];
  await boxes.assign(item.id, created.id);
  assert.ok((await api.listBoxes()).find(b => b.id === created.id).item_ids.includes(item.id));
  const other = (await api.listBoxes())[0];
  await boxes.assign(item.id, other.id);
  assert.equal((await api.listItems()).find(i => i.id === item.id).box_id, other.id);
  await boxes.assign(item.id, null);
  assert.equal((await api.listItems()).find(i => i.id === item.id).box_id, null);
  online = false;
  await assert.rejects(boxes.assign(item.id, created.id), /connection/i);
});
