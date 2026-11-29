import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { request } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReceiver } from './receiver.mjs';

test('authentication, validation and coalescing', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'receiver-'));
  const marker = join(dir, 'runs');
  const script = `require('fs').appendFileSync(${JSON.stringify(marker)},'run\\n');setTimeout(()=>{},400)`;
  const encoded = Buffer.from(script).toString('base64');
  const command = `node -e eval(Buffer.from('${encoded}','base64').toString())`;
  const server = createReceiver({ secret: 'test-secret', command });
  await new Promise(resolve => server.listen(0, resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await rm(dir, { recursive: true, force: true }); });
  const send = (body = '{}', timestamp = String(Math.floor(Date.now() / 1000)), signature, method = 'POST') => new Promise((resolve, reject) => {
    signature ??= 'sha256=' + createHmac('sha256', 'test-secret').update(`${timestamp}.${body}`).digest('hex');
    const req = request({ port: server.address().port, path: '/hook', method, headers: { 'X-Cables-Timestamp': timestamp, 'X-Cables-Signature': signature } }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject); req.end(body);
  });
  const runs = async () => (await readFile(marker, 'utf8').catch(() => '')).split('\n').filter(Boolean).length;
  const waitFor = async count => {
    const deadline = Date.now() + 5000;
    while (await runs() < count && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(await runs(), count);
  };
  assert.equal(await send('{}', undefined, 'sha256=' + '0'.repeat(64)), 401);
  assert.equal(await send('{}', String(Math.floor(Date.now() / 1000) - 301)), 401);
  assert.equal(await send('{}', String(Math.floor(Date.now() / 1000) + 62)), 401);
  assert.equal(await send('{'), 400);
  assert.equal(await send('x'.repeat(16385)), 413);
  assert.equal(await send('{}', undefined, undefined, 'GET'), 405);
  assert.equal(await runs(), 0);
  assert.equal(await send(), 202);
  await waitFor(1);
  assert.equal(await send(), 202);
  assert.equal(await send(), 202);
  await waitFor(2);
  await new Promise(resolve => setTimeout(resolve, 600));
  assert.equal(await runs(), 2);
});
