import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePairPayload } from '../pair-code.mjs';

test('pairing QR validates code and safe server address', () => {
  assert.deepEqual(parsePairPayload('cables-pair://23456789ab?server=https%3A%2F%2Fexample.invalid'), { code: '23456789AB', server: 'https://example.invalid' });
  for (const value of ['cables://box/BOX-2345', 'cables-pair://23456789AB', 'cables-pair://23456789AB?server=ftp%3A%2F%2Fexample.invalid', 'cables-pair://23456789AB?server=https%3A%2F%2Fu%3Ap%40example.invalid', 'cables-pair://23456789AB?server=' + 'x'.repeat(3000), 'cables-pair://INVALID000?server=https%3A%2F%2Fexample.invalid']) assert.equal(parsePairPayload(value), null);
});
