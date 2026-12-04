import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createItems } from '../screens/items.mjs';
import { createMockAdapter } from './mock-core.mjs';

test('filters combine disposition and visible status, and draft edits persist without changing disposition', async () => {
  const api = createMockAdapter('all');
  const items = await createItems(api);
  assert.equal(items.list({ disposition: 'keep', status: 'confirmed' }).length, 1);
  assert.equal(items.list({ disposition: 'keep', status: 'queued' }).length, 0);
  const draft = items.list({ status: 'queued' })[0];
  assert.equal(draft.disposition, 'undecided');
  await items.save(draft.id, { name: 'Adapter cable', kind: 'USB', notes: 'Check later' });
  const saved = (await api.listItems()).find(item => item.id === draft.id);
  assert.equal(saved.name, 'Adapter cable');
  assert.equal(saved.disposition, 'undecided');
  assert.equal(saved.status, 'draft');
});

test('filters combine across box, decision and status, with "not in a box" and "decided (any)"', async () => {
  const { filterItems } = await import('../screens/items.mjs');
  const items = [
    { id: 'a', box_id: null, disposition: 'keep', status: 'confirmed' },
    { id: 'b', box_id: 'x', disposition: 'keep', status: 'confirmed' },
    { id: 'c', box_id: null, disposition: 'undecided', status: 'confirmed' },
    { id: 'd', box_id: null, disposition: 'sell', status: 'confirmed' },
  ];
  const ids = filters => filterItems(items, [], filters).map(item => item.id);
  assert.deepEqual(ids({ boxId: 'none', disposition: 'keep' }), ['a']);
  assert.deepEqual(ids({ boxId: 'none', disposition: 'decided' }), ['a', 'd']);
  assert.deepEqual(ids({ boxId: 'x' }), ['b']);
  assert.deepEqual(ids({ disposition: 'undecided' }), ['c']);
  assert.deepEqual(ids({}), ['a', 'b', 'c', 'd']);
});
