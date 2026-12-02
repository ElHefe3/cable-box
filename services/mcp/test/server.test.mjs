import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aXcAAAAASUVORK5CYII=', 'base64');
const entry = fileURLToPath(new URL('../src/server.mjs', import.meta.url));

test('client drains queue, retries invalid results and releases jobs', async (t) => {
  const jobs = Array.from({ length: 10 }, (_, i) => ({ id: String(i + 1), status: 'queued' }));
  const api = createServer(async (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer test-token');
    if (req.url === '/jobs/claim') {
      const job = jobs.find(j => j.status === 'queued');
      if (!job) return res.writeHead(204).end();
      job.status = 'claimed'; return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(job));
    }
    const match = req.url.match(/^\/jobs\/(\d+)\/(photo|result|release|fail)$/);
    if (!match) return res.writeHead(404).end();
    const job = jobs.find(j => j.id === match[1]);
    let body = ''; for await (const chunk of req) body += chunk;
    if (match[2] === 'photo') return res.writeHead(200, { 'content-type': 'image/png' }).end(png);
    if (match[2] === 'fail') { job.status = 'failed'; job.reason = JSON.parse(body).reason; return res.end(JSON.stringify(job)); }
    if (match[2] === 'release') { job.status = 'queued'; return res.end(JSON.stringify(job)); }
    if (JSON.parse(body).status === 'bad') return res.writeHead(422, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { code: 'invalid_result', message: 'Fix the status' } }));
    job.status = 'done'; return res.end(JSON.stringify(job));
  });
  await new Promise(resolve => api.listen(0, '127.0.0.1', resolve));
  t.after(() => api.close());
  const transport = new StdioClientTransport({ command: process.execPath, args: [entry], env: { ...process.env, API_BASE_URL: `http://127.0.0.1:${api.address().port}`, MCP_API_TOKEN: 'test-token' } });
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(transport); t.after(() => client.close());
  assert.deepEqual((await client.listTools()).tools.map(x => x.name).sort(), ['claim_jobs', 'fail_job', 'get_box', 'get_item', 'list_boxes', 'release_job', 'search_items', 'submit_result']);
  let claimed = await client.callTool({ name: 'claim_jobs', arguments: { limit: 1 } });
  assert.equal(claimed.content[1].data, png.toString('base64')); assert.equal(claimed.content[1].mimeType, 'image/png');
  const invalid = await client.callTool({ name: 'submit_result', arguments: { job_id: '1', result: { status: 'bad' } } });
  assert.equal(invalid.isError, true); assert.match(invalid.content[0].text, /Fix the status/);
  await client.callTool({ name: 'release_job', arguments: { job_id: '1' } });
  let done = 0;
  while (true) {
    claimed = await client.callTool({ name: 'claim_jobs', arguments: {} });
    const ids = claimed.content.filter(x => x.type === 'text' && x.text.startsWith('Job ID: ')).map(x => x.text.slice(8));
    if (!ids.length) { assert.match(claimed.content[0].text, /empty/i); break; }
    for (const id of ids) {
      const result = await client.callTool({ name: 'submit_result', arguments: { job_id: id, result: { job_id: id, status: 'identified' } } });
      assert.notEqual(result.isError, true); done++;
    }
  }
  assert.equal(done, 10); assert.ok(jobs.every(j => j.status === 'done'));
  jobs.push({ id: '11', status: 'claimed' });
  const failed = await client.callTool({ name: 'fail_job', arguments: { job_id: '11', reason: 'Photo is corrupt' } });
  assert.ok(!failed.isError);
  assert.equal(jobs.find(j => j.id === '11').status, 'failed');
  assert.equal(jobs.find(j => j.id === '11').reason, 'Photo is corrupt');
});

test('missing config fails clearly without printing token', () => {
  const { API_BASE_URL, MCP_API_TOKEN, ...env } = process.env;
  const run = spawnSync(process.execPath, [entry], { env: { ...env, MCP_API_TOKEN: 'secret-token' }, encoding: 'utf8' });
  assert.notEqual(run.status, 0); assert.match(run.stderr, /API_BASE_URL/); assert.doesNotMatch(run.stderr, /secret-token/);
});
