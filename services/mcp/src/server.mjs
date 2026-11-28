import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const missing = ['API_BASE_URL', 'MCP_API_TOKEN'].filter(name => !process.env[name]?.trim());
if (missing.length) {
  console.error(`Missing required configuration: ${missing.join(', ')}`);
  process.exit(1);
}
const base = process.env.API_BASE_URL.replace(/\/+$/, '');
const token = process.env.MCP_API_TOKEN;
const server = new McpServer({ name: 'cables-mcp', version: '0.1.0' });
const jobPath = (id, action) => `/jobs/${encodeURIComponent(id)}/${action}`;
async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${base}${path}`, { ...options, headers: { Authorization: `Bearer ${token}`, ...options.headers } });
  } catch {
    throw new Error('Could not reach the API');
  }
  if (!response.ok) {
    let message = `API request failed (${response.status})`;
    try { const body = await response.json(); if (typeof body.error?.message === 'string') message = body.error.message; } catch { /* No structured error. */ }
    throw new Error(message.replaceAll(token, '[redacted]'));
  }
  return response;
}
const failure = error => ({ isError: true, content: [{ type: 'text', text: error.message }] });
server.registerTool('claim_jobs', {
  description: 'Claim up to 10 queued jobs and retrieve each photo for identification.',
  inputSchema: { limit: z.number().int().min(1).max(10).default(5) }
}, async ({ limit }) => {
  const claimed = [];
  try {
    for (let i = 0; i < limit; i++) {
      const response = await request('/jobs/claim', { method: 'POST' });
      if (response.status === 204) break;
      const job = await response.json();
      claimed.push(job.id);
    }
    if (!claimed.length) return { content: [{ type: 'text', text: 'The job queue is empty.' }] };
    const content = [];
    for (const id of claimed) {
      const photo = await request(jobPath(id, 'photo'));
      const mimeType = photo.headers.get('content-type')?.split(';')[0].trim();
      if (!mimeType?.startsWith('image/')) throw new Error(`Photo for job ${id} has no image content type`);
      content.push({ type: 'text', text: `Job ID: ${id}` }, { type: 'image', data: Buffer.from(await photo.arrayBuffer()).toString('base64'), mimeType });
    }
    return { content };
  } catch (error) {
    const unreleased = [];
    for (const id of claimed) {
      try { await request(jobPath(id, 'release'), { method: 'POST' }); } catch { unreleased.push(id); }
    }
    return failure(new Error(`${error.message}${unreleased.length ? `; could not release jobs: ${unreleased.join(', ')}` : ''}`));
  }
});
server.registerTool('submit_result', {
  description: 'Submit a result for a claimed job. Result requires job_id and status (identified or needs_human); optional cable has type (text), connectors (a list of text, one per visible end), visible_length_cm (a number or null), markings (one text string or null, not a list), likely_standard (text or null) and condition_notes (text or null); recommendation has action (keep, recycle or undecided) and reason; confidence is 0..1, and needs_human and needs_human_reason may be supplied. Unknown is valid: omit unknown facts or use null where allowed. Set status to needs_human when unsure. The API validates the full contract and returns errors you can fix and resubmit.',
  inputSchema: { job_id: z.string().min(1), result: z.record(z.string(), z.unknown()) }
}, async ({ job_id, result }) => {
  try {
    await request(jobPath(job_id, 'result'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(result) });
    return { content: [{ type: 'text', text: `Result submitted for job ${job_id}.` }] };
  } catch (error) { return failure(error); }
});
server.registerTool('release_job', {
  description: 'Return a claimed job to the queue when you cannot finish it.',
  inputSchema: { job_id: z.string().min(1) }
}, async ({ job_id }) => {
  try {
    await request(jobPath(job_id, 'release'), { method: 'POST' });
    return { content: [{ type: 'text', text: `Job ${job_id} returned to the queue.` }] };
  } catch (error) { return failure(error); }
});
server.registerTool('fail_job', {
  description: 'Mark a claimed job as failed when the photo cannot be identified by anyone, for example it is corrupt or not a photo of a cable at all. Give a short reason the owner will read. Prefer submit_result with status needs_human when the photo is fine but you are unsure; use release_job when you simply cannot finish.',
  inputSchema: { job_id: z.string().min(1), reason: z.string().min(1).max(300) }
}, async ({ job_id, reason }) => {
  try {
    await request(jobPath(job_id, 'fail'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) });
    return { content: [{ type: 'text', text: `Job ${job_id} marked as failed.` }] };
  } catch (error) { return failure(error); }
});
await server.connect(new StdioServerTransport());
