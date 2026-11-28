import test from 'node:test';
import assert from 'node:assert/strict';
import { createTauriAdapter } from '../api.mjs';

test('search encodes queries and manual creation sends server fields', async () => {
  const calls = [];
  const api = createTauriAdapter(async (command, args) => {
    calls.push([command, args]);
    if (command === 'server_call' && args.method === 'GET') return { items: [] };
    if (command === 'server_call') return { id: 'new', status: 'draft', name: args.body.name, disposition: 'undecided', photo_count: 0 };
    throw new Error(command);
  });
  await api.listItems({ q: 'USB & 50%', boxId: 'box 1', disposition: 'keep', status: 'draft' });
  assert.deepEqual(calls[0], ['server_call', { method: 'GET', path: '/items?q=USB+%26+50%25&box_id=box+1&disposition=keep&status=draft' }]);
  const item = await api.createItem({ name: 'Cable', notes: 'note', cable_type: 'USB' });
  assert.equal(item.status, 'draft');
  assert.deepEqual(calls[1], ['server_call', { method: 'POST', path: '/items', body: { name: 'Cable', notes: 'note', cable_type: 'USB' } }]);
});

test('manual creation propagates server rejection', async () => {
  const api = createTauriAdapter(async () => { throw 'Name rejected'; });
  await assert.rejects(api.createItem({ name: 'bad' }), /Name rejected/);
});
test('local filtering includes box membership', async () => {
  const { filterItems } = await import('../screens/items.mjs');
  assert.deepEqual(filterItems([{ id: 'a', box_id: 'one' }, { id: 'b', box_id: null }], [], { boxId: 'one' }).map(x => x.id), ['a']);
});
