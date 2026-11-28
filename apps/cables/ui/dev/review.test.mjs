import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReview } from '../screens/review.mjs';
import { createMockAdapter } from './mock-core.mjs';

test('review actions preserve saved state until tapped and undo restores it', async () => {
  const api = createMockAdapter('needs_review');
  const [item] = await api.listItems();
  const review = await createReview(api, item);
  assert.equal(review.item.disposition, 'undecided');
  assert.equal((await api.listItems())[0].disposition, 'undecided');
  await review.decide('recycle');
  assert.equal(review.item.disposition, 'recycle');
  assert.equal(review.item.status, 'confirmed');
  await review.undo();
  assert.equal(review.item.disposition, 'undecided');
  assert.equal(review.item.status, 'needs_review');
});

test('reject preserves a prior disposition and undo restores review status', async () => {
  const api = createMockAdapter('confirmed');
  const [item] = await api.listItems();
  await api.updateItem(item.id, { status: 'needs_review' });
  const review = await createReview(api, (await api.listItems())[0]);
  await review.decide(null);
  assert.equal(review.item.disposition, 'keep');
  await review.undo();
  assert.equal(review.item.status, 'needs_review');
  assert.equal(review.item.disposition, 'keep');
});

test('undo refuses to overwrite a later decision', async () => {
  const api = createMockAdapter('needs_review');
  const [item] = await api.listItems();
  const review = await createReview(api, item);
  await review.decide('recycle');
  await api.updateItem(item.id, { disposition: 'keep' });
  await assert.rejects(review.undo(), /Item changed/);
  assert.equal((await api.listItems())[0].disposition, 'keep');
});


test('rejected decisions and undo retain the accepted state and undo availability', async () => {
  const api = createMockAdapter('needs_review');
  const [item] = await api.listItems();
  const review = await createReview(api, item);
  const update = api.updateItem;
  api.updateItem = async () => { throw new Error('Server rejected decision'); };
  await assert.rejects(review.decide('keep'), /Server rejected decision/);
  assert.equal(review.item.disposition, 'undecided'); assert.equal(review.canUndo, false);
  api.updateItem = update; await review.decide('recycle');
  api.updateItem = async () => { throw new Error('Server rejected undo'); };
  await assert.rejects(review.undo(), /Server rejected undo/);
  assert.equal(review.item.disposition, 'recycle'); assert.equal(review.canUndo, true);
});
