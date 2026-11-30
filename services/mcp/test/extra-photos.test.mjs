import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const entry = fileURLToPath(new URL('../src/server.mjs', import.meta.url));
const png = (tag) => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(tag)]);

test('claim_jobs passes on the owner hint after the photos', async (t) => {
  let claimed = false;
  const api = createServer((req, res) => {
    if (req.url === '/jobs/claim') {
      if (claimed) return res.writeHead(204).end();
      claimed = true;
      return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id: 'j2', prompt: ' This is a laptop charger ', extra_photo_ids: [] }));
    }
    if (req.url === '/jobs/j2/photo') return res.writeHead(200, { 'content-type': 'image/png' }).end(png('main'));
    res.writeHead(404).end();
  });
  await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));
  t.after(() => api.close());
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [entry],
    env: { ...process.env, API_BASE_URL: `http://127.0.0.1:${api.address().port}`, MCP_API_TOKEN: 'test-token' }
  }));
  t.after(() => client.close());
  const result = await client.callTool({ name: 'claim_jobs', arguments: { limit: 1 } });
  assert.deepEqual(result.content.map((part) => part.type), ['text', 'image', 'text']);
  assert.equal(result.content[2].text, 'Owner hint for job j2: This is a laptop charger');
});

test('claim_jobs returns every photo of an item, main photo first, extras labelled', async (t) => {
  let claimed = false;
  const api = createServer((req, res) => {
    if (req.url === '/jobs/claim') {
      if (claimed) return res.writeHead(204).end();
      claimed = true;
      return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id: 'j1', extra_photo_ids: ['pa', 'pb', 'pc', 'pd'] }));
    }
    const m = req.url.match(/^\/jobs\/j1\/(photo|photos\/(p[a-d]))$/);
    if (!m) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'image/png' }).end(png(m[2] ?? 'main'));
  });
  await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));
  t.after(() => api.close());
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [entry],
    env: { ...process.env, API_BASE_URL: `http://127.0.0.1:${api.address().port}`, MCP_API_TOKEN: 'test-token' }
  }));
  t.after(() => client.close());

  const result = await client.callTool({ name: 'claim_jobs', arguments: { limit: 1 } });
  const kinds = result.content.map((part) => part.type);
  assert.deepEqual(kinds, ['text', 'image', 'text', 'image', 'text', 'image', 'text', 'image']);
  assert.equal(result.content[0].text, 'Job ID: j1');
  assert.equal(result.content[1].data, png('main').toString('base64'));
  assert.match(result.content[2].text, /Another photo of job j1 \(photo 2 of 4\)/);
  assert.equal(result.content[3].data, png('pa').toString('base64'));
  // At most three extras are sent, to keep the cost of a claim bounded.
  assert.match(result.content[6].text, /photo 4 of 4/);
});
