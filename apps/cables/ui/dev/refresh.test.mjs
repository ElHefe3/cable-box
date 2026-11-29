import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTauriAdapter } from '../api.mjs';
import { createRefreshSchedule } from '../refresh.mjs';

test('fake invoke result arrives on the timer and the list keeps refreshing', async () => {
  let result = null, callback, calls = 0;
  const api = createTauriAdapter(async command => {
    if (command === 'fetch_items') { calls++; return { items: [{ id: 'one', created_at: '2026-01-01', disposition: 'undecided', result }] }; }
    throw Error('no photo');
  });
  let items;
  const schedule = createRefreshSchedule(async () => { items = await api.listItems(); schedule.update(items); }, {
    setTimeout: fn => { callback = async () => { callback = undefined; await fn(); }; return 1; }, clearTimeout: () => { callback = undefined; },
  });
  await api.listItems().then(value => { items = value; schedule.update(items); });
  assert.equal(items[0].status, 'identifying');
  result = { status: 'needs_human' };
  await callback();
  assert.equal(items[0].status, 'needs_review');
  assert.equal(calls, 2);
  assert.equal(typeof callback, 'function', 'it keeps refreshing slowly after the work is done');
  schedule.update([{ status: 'identifying' }]);
  schedule.visibility(false);
  assert.equal(callback, undefined);
  await schedule.visibility(true);
  assert.equal(calls, 3);
});
