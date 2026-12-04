import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const entry = fileURLToPath(new URL('../src/server.mjs', import.meta.url));
const secret = 'local-secret-0123456789';
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('x')]);
const items = [{ id: 'i1', name: null, kind: 'XLR audio cable', status: 'needs_review', disposition: 'keep', box_id: null, photo_count: 1, extra_photo_ids: [], fields: [], result: null }];

async function start(t) {
  const calls = [];
  const api = createServer((req, res) => {
    calls.push(`${req.method} ${req.url}`);
    assert.equal(req.headers.authorization, 'Bearer api-token');
    const send = body => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (req.url === '/boxes') return send({ boxes: [] });
    if (req.url.startsWith('/items?')) return send({ items });
    if (req.url === '/items/i1/photo') return res.writeHead(200, { 'content-type': 'image/png' }).end(png);
    res.writeHead(404).end();
  });
  await new Promise(resolve => api.listen(0, '127.0.0.1', resolve));
  t.after(() => api.close());
  const child = spawn(process.execPath, [entry], { env: { ...process.env, API_BASE_URL: `http://127.0.0.1:${api.address().port}`, MCP_API_TOKEN: 'api-token', MCP_TRANSPORT: 'http', MCP_HTTP_PORT: '0', MCP_HTTP_SECRET: secret }, stdio: ['ignore', 'ignore', 'pipe'] });
  t.after(() => child.kill());
  const port = await new Promise((resolve, reject) => {
    let log = '';
    child.stderr.on('data', chunk => { log += chunk; const match = log.match(/127\.0\.0\.1:(\d+)\/mcp/); if (match) resolve(Number(match[1])); });
    child.on('exit', () => reject(new Error(`exited: ${log}`)));
  });
  return { port, calls, url: `http://127.0.0.1:${port}/mcp` };
}
const post = (port, headers, body = '{}') => new Promise((resolve, reject) => {
  const req = httpRequest({ host: '127.0.0.1', port, path: '/mcp', method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers } }, res => {
    let text = ''; res.on('data', chunk => { text += chunk; }); res.on('end', () => resolve({ status: res.statusCode, text }));
  });
  req.on('error', error => resolve({ status: error.code, text: '' })); req.end(body);
});

test('HTTP mode serves only the viewing tools and works with a normal MCP client', async t => {
  const { url } = await start(t);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { authorization: `Bearer ${secret}` } } }));
  t.after(() => client.close());
  assert.deepEqual((await client.listTools()).tools.map(tool => tool.name).sort(), ['get_box', 'get_item', 'list_boxes', 'search_items']);
  const result = await client.callTool({ name: 'search_items', arguments: { query: 'xlr' } });
  assert.equal(result.structuredContent.items[0].name, 'XLR audio cable');
  assert.equal(result.content.filter(c => c.type === 'image').length, 1);
  const tool = await client.callTool({ name: 'claim_jobs', arguments: {} }).catch(error => error);
  assert.ok(tool.isError || tool instanceof Error, 'identifying tools are not offered over HTTP');
});

test('HTTP mode rejects missing or wrong secrets, browsers and other hosts', async t => {
  const { port, calls } = await start(t);
  assert.equal((await post(port, {})).status, 401);
  assert.equal((await post(port, { authorization: 'Bearer wrong' })).status, 401);
  assert.equal((await post(port, { authorization: 'Bearer api-token' })).status, 401, 'the API token is not the HTTP secret');
  assert.equal((await post(port, { authorization: `Bearer ${secret}`, origin: 'https://evil.example' })).status, 403);
  assert.equal((await post(port, { authorization: `Bearer ${secret}`, host: 'evil.example' })).status, 403);
  assert.deepEqual(calls, [], 'nothing reached the API');
  const wrongPath = await new Promise(resolve => httpRequest({ host: '127.0.0.1', port, path: '/other', method: 'POST' }, res => resolve(res.statusCode)).on('error', () => resolve('reset')).end());
  assert.equal(wrongPath, 404);
});

test('HTTP mode refuses to start without a secret', () => {
  const run = spawnSync(process.execPath, [entry], { env: { ...process.env, API_BASE_URL: 'http://127.0.0.1:1', MCP_API_TOKEN: 'api-token', MCP_TRANSPORT: 'http', MCP_HTTP_SECRET: 'short' }, encoding: 'utf8' });
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /MCP_HTTP_SECRET/);
  assert.ok(!run.stderr.includes('api-token'));
});
