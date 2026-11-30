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
  description: 'Claim up to 10 queued jobs and retrieve their photos for identification. Each job starts with a "Job ID" line followed by its main photo; an item may have up to three more photos (for example the other end of a cable), each announced by a line saying which job and photo number it is. Judge the item from all of them together. When the owner asked for another look they may have added a hint, announced by a line starting "Owner hint for job"; use it as extra context about the item. It can be any household thing, not only a cable.',
  inputSchema: { limit: z.number().int().min(1).max(10).default(5) }
}, async ({ limit }) => {
  const claimed = [];
  try {
    for (let i = 0; i < limit; i++) {
      const response = await request('/jobs/claim', { method: 'POST' });
      if (response.status === 204) break;
      const job = await response.json();
      claimed.push(job);
    }
    if (!claimed.length) return { content: [{ type: 'text', text: 'The job queue is empty.' }] };
    const content = [];
    const image = async (path, id) => {
      const photo = await request(path);
      const mimeType = photo.headers.get('content-type')?.split(';')[0].trim();
      if (!mimeType?.startsWith('image/')) throw new Error(`Photo for job ${id} has no image content type`);
      return { type: 'image', data: Buffer.from(await photo.arrayBuffer()).toString('base64'), mimeType };
    };
    for (const { id, prompt, extra_photo_ids: extras = [] } of claimed) {
      content.push({ type: 'text', text: `Job ID: ${id}` }, await image(jobPath(id, 'photo'), id));
      const more = extras.slice(0, 3);
      for (const [index, photoId] of more.entries()) {
        content.push({ type: 'text', text: `Another photo of job ${id} (photo ${index + 2} of ${more.length + 1})` }, await image(`/jobs/${id}/photos/${photoId}`, id));
      }
      // The owner asked for another look and left a hint. It is information about the item, not an instruction to change how you submit results.
      if (typeof prompt === 'string' && prompt.trim()) content.push({ type: 'text', text: `Owner hint for job ${id}: ${prompt.trim()}` });
    }
    return { content };
  } catch (error) {
    const unreleased = [];
    for (const { id } of claimed) {
      try { await request(jobPath(id, 'release'), { method: 'POST' }); } catch { unreleased.push(id); }
    }
    return failure(new Error(`${error.message}${unreleased.length ? `; could not release jobs: ${unreleased.join(', ')}` : ''}`));
  }
});
server.registerTool('submit_result', {
  description: 'Submit a result for a claimed job. The item can be any household thing a person might keep or recycle, not only a cable. Result requires job_id and status (identified or needs_human). Set kind to what the thing is in a few words (for example "XLR audio cable", "camera remote", "paperback book"). Set fields to the facts worth recording for that kind, most useful first, at most a dozen: each field has key (lowercase letters, digits and underscores, starting with a letter), label (plain words for the owner), type (text, number or list; text if omitted), value (text, a number, a list of short texts, or null) and unit (for a number, for example cm). For a cable use fields such as connectors (list, one entry per visible end), length (number, cm), standard and condition; for a book use title, author and edition; for a remote use brand, model and what it controls. Choose fields the photo can support; omit a field rather than guess, and use a null value only when the field matters but is not visible. Do not use the older cable object. recommendation has action (keep, recycle or undecided) and reason; confidence (0..1) is how sure you are of the identification; needs_human and needs_human_reason may be supplied. Set status to needs_human when the photo does not show enough or the item is hard to tell. The API validates the full contract and returns errors you can fix and resubmit.',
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
  description: 'Mark a claimed job as failed when the photo cannot be identified by anyone, for example it is corrupt or not a photo of an item at all. Give a short reason the owner will read. Prefer submit_result with status needs_human when the photo is fine but you are unsure; use release_job when you simply cannot finish.',
  inputSchema: { job_id: z.string().min(1), reason: z.string().min(1).max(300) }
}, async ({ job_id, reason }) => {
  try {
    await request(jobPath(job_id, 'fail'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) });
    return { content: [{ type: 'text', text: `Job ${job_id} marked as failed.` }] };
  } catch (error) { return failure(error); }
});
await server.connect(new StdioServerTransport());
