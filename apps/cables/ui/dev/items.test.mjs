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
  await items.save(draft.id, { name: 'Adapter cable', cable_type: 'USB', notes: 'Check later' });
  const saved = (await api.listItems()).find(item => item.id === draft.id);
  assert.equal(saved.name, 'Adapter cable');
  assert.equal(saved.disposition, 'undecided');
  assert.equal(saved.status, 'draft');
});
