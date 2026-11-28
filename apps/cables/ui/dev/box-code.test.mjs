import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeBoxPayload, parseBoxPayload, parseManualBoxCode } from '../box-code.mjs';

test('box payload and manual entry validate and normalize the same code', () => {
  assert.equal(encodeBoxPayload('BOX-7K3M'), 'cables://box/BOX-7K3M');
  assert.equal(parseBoxPayload(encodeBoxPayload('BOX-7K3M')), 'BOX-7K3M');
  assert.equal(parseBoxPayload(' CABLES://BOX/7k3m?future=1 '), 'BOX-7K3M');
  assert.equal(parseManualBoxCode(' box-7k3m '), 'BOX-7K3M');
  assert.equal(parseManualBoxCode('7k3m'), 'BOX-7K3M');
  for (const value of ['https://box/BOX-7K3M', 'cables://other/BOX-7K3M', 'cables://box/BOX-0I1O', 'cables://box/BOX-7K3M/extra', 'BOX-7K3M']) assert.equal(parseBoxPayload(value), null);
  for (const value of ['BOX-0I1O', '7K3', 'BOX-7K3M?x=1', '']) assert.equal(parseManualBoxCode(value), null);
  assert.throws(() => encodeBoxPayload('bad'));
});
