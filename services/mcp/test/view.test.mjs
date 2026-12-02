import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const entry = fileURLToPath(new URL('../src/server.mjs', import.meta.url));
const png = tag => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(tag)]);
const big = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(4_100_000)]);
const boxes = [
  { id: 'b1', code: 'BOX-AB23', label: 'Audio cables', description: 'XLR and RCA', item_ids: ['i1', 'i2'] },
  { id: 'b2', code: 'BOX-CD45', label: 'Audio spares', description: '', item_ids: [] }
];
const items = [
  { id: 'i1', name: 'Black XLR cable', kind: 'XLR audio cable', status: 'needs_review', disposition: 'keep', box_id: 'b1', notes: null, photo_count: 2, extra_photo_ids: ['p2'], created_at: '2026-11-30T10:00:00Z',
    fields: [{ key: 'length', label: 'Length', type: 'number', value: 300, unit: 'cm', source: 'ai' }, { key: 'connectors', label: 'Connectors', type: 'list', value: ['XLR male', 'XLR female'], source: 'ai' }],
    result: { recommendation: { action: 'keep', reason: 'Balanced audio, in good shape' }, confidence: 0.9, needs_human: false }, job_status: 'identified' },
  { id: 'i2', name: 'Huge photo item', kind: 'USB-C cable', status: 'needs_review', disposition: 'undecided', box_id: 'b1', notes: 'big file', photo_count: 1, extra_photo_ids: [], created_at: '2026-11-30T11:00:00Z', fields: [], result: null },
  { id: 'i3', name: null, kind: 'HDMI cable', status: 'confirmed', disposition: 'recycle', box_id: null, notes: null, photo_count: 0, extra_photo_ids: [], created_at: '2026-11-30T12:00:00Z', fields: [], result: null }
];

async function connect(t) {
  const seen = [];
  const api = createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    assert.equal(req.headers.authorization, 'Bearer test-token');
    const url = new URL(req.url, 'http://x');
    const send = (body, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (req.method !== 'GET') return res.writeHead(405).end();
    if (url.pathname === '/boxes') return send({ boxes });
    const box = url.pathname.match(/^\/boxes\/(\w+)$/);
    if (box) return boxes.find(b => b.id === box[1]) ? send(boxes.find(b => b.id === box[1])) : send({ error: { message: 'Not found' } }, 404);
    if (url.pathname === '/items') {
      const q = url.searchParams.get('q')?.toLowerCase();
      const boxId = url.searchParams.get('box_id');
      const disposition = url.searchParams.get('disposition');
      return send({ items: items.filter(i => (!q || `${i.name} ${i.kind}`.toLowerCase().includes(q)) && (!boxId || i.box_id === boxId) && (!disposition || i.disposition === disposition)) });
    }
    const item = url.pathname.match(/^\/items\/(\w+)$/);
    if (item) return items.find(i => i.id === item[1]) ? send(items.find(i => i.id === item[1])) : send({ error: { message: 'Not found' } }, 404);
    if (url.pathname === '/items/i1/photo') return res.writeHead(200, { 'content-type': 'image/png' }).end(png('main'));
    if (url.pathname === '/items/i1/photos/p2') return res.writeHead(200, { 'content-type': 'image/png' }).end(png('other end'));
    if (url.pathname === '/items/i2/photo') return res.writeHead(200, { 'content-type': 'image/png' }).end(big);
    res.writeHead(404).end();
  });
  await new Promise(resolve => api.listen(0, '127.0.0.1', resolve));
  t.after(() => api.close());
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [entry], env: { ...process.env, API_BASE_URL: `http://127.0.0.1:${api.address().port}`, MCP_API_TOKEN: 'test-token' } }));
  t.after(() => client.close());
  return { client, seen };
}
const texts = result => result.content.filter(c => c.type === 'text').map(c => c.text).join('\n');
const images = result => result.content.filter(c => c.type === 'image');

test('searching for a cable returns structured details and its photo', async t => {
  const { client } = await connect(t);
  const result = await client.callTool({ name: 'search_items', arguments: { query: 'xlr' } });
  assert.notEqual(result.isError, true);
  const found = result.structuredContent;
  assert.equal(found.count, 1);
  assert.deepEqual(found.items[0].box, { id: 'b1', code: 'BOX-AB23', label: 'Audio cables' });
  assert.deepEqual(found.items[0].fields[0], { label: 'Length', value: 300, unit: 'cm' });
  assert.equal(found.items[0].recommendation.action, 'keep');
  assert.equal(found.items[0].confidence, 0.9);
  assert.ok(!('source' in found.items[0].fields[0]), 'internal field data is not exposed');
  assert.equal(JSON.parse(result.content[0].text).items[0].id, 'i1');
  assert.equal(images(result).length, 1);
  assert.equal(images(result)[0].data, png('main').toString('base64'));
  assert.equal(images(result)[0].mimeType, 'image/png');
});

test('an item with no name is labelled by its kind', async t => {
  const { client } = await connect(t);
  const result = await client.callTool({ name: 'search_items', arguments: { query: 'hdmi' } });
  assert.equal(result.structuredContent.items[0].name, 'HDMI cable');
});

test('search by box code and disposition, and a search with no match', async t => {
  const { client } = await connect(t);
  const inBox = await client.callTool({ name: 'search_items', arguments: { box: 'ab23', photos: 0 } });
  assert.deepEqual(inBox.structuredContent.items.map(i => i.id), ['i1', 'i2']);
  assert.equal(images(inBox).length, 0);
  const recycle = await client.callTool({ name: 'search_items', arguments: { disposition: 'recycle' } });
  assert.deepEqual(recycle.structuredContent.items.map(i => [i.id, i.box]), [['i3', null]]);
  const none = await client.callTool({ name: 'search_items', arguments: { query: 'violin' } });
  assert.equal(none.structuredContent.count, 0);
  assert.match(texts(none), /No items match/);
});

test('a photo over the size cap is described, not sent', async t => {
  const { client } = await connect(t);
  const result = await client.callTool({ name: 'search_items', arguments: { query: 'huge' } });
  assert.equal(images(result).length, 0);
  assert.match(texts(result), /too large to show here/);
});

test('get_item gives every photo and the box', async t => {
  const { client } = await connect(t);
  const result = await client.callTool({ name: 'get_item', arguments: { id: 'i1' } });
  assert.equal(result.structuredContent.box.code, 'BOX-AB23');
  assert.equal(result.structuredContent.reason, 'Balanced audio, in good shape');
  assert.deepEqual(images(result).map(i => i.data), [png('main').toString('base64'), png('other end').toString('base64')]);
  const missing = await client.callTool({ name: 'get_item', arguments: { id: 'zzz' } });
  assert.equal(missing.isError, true);
  assert.match(texts(missing), /Not found/);
});

test('boxes: list, open by code or label, and clear errors', async t => {
  const { client } = await connect(t);
  const listed = await client.callTool({ name: 'list_boxes', arguments: {} });
  assert.deepEqual(listed.structuredContent.boxes.map(b => [b.code, b.item_count]), [['BOX-AB23', 2], ['BOX-CD45', 0]]);
  const byCode = await client.callTool({ name: 'get_box', arguments: { box: 'BOX-AB23' } });
  assert.equal(byCode.structuredContent.item_count, 2);
  assert.deepEqual(byCode.structuredContent.items.map(i => i.id), ['i1', 'i2']);
  const byLabel = await client.callTool({ name: 'get_box', arguments: { box: 'cables' } });
  assert.equal(byLabel.structuredContent.box.code, 'BOX-AB23');
  const empty = await client.callTool({ name: 'get_box', arguments: { box: 'BOX-CD45' } });
  assert.deepEqual(empty.structuredContent.items, []);
  const ambiguous = await client.callTool({ name: 'get_box', arguments: { box: 'audio' } });
  assert.equal(ambiguous.isError, true);
  assert.match(texts(ambiguous), /More than one box/);
  const unknown = await client.callTool({ name: 'get_box', arguments: { box: 'BOX-ZZZZ' } });
  assert.equal(unknown.isError, true);
  assert.match(texts(unknown), /No box matches/);
});

test('the viewing tools only ever read', async t => {
  const { client, seen } = await connect(t);
  await client.callTool({ name: 'search_items', arguments: { query: 'xlr' } });
  await client.callTool({ name: 'get_item', arguments: { id: 'i1' } });
  await client.callTool({ name: 'list_boxes', arguments: {} });
  await client.callTool({ name: 'get_box', arguments: { box: 'BOX-AB23' } });
  assert.ok(seen.length > 4 && seen.every(line => line.startsWith('GET ')), seen.join(', '));
});
