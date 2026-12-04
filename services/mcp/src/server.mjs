import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createServer } from 'node:http';
import { timingSafeEqual, createHash } from 'node:crypto';
import { z } from 'zod';

const missing = ['API_BASE_URL', 'MCP_API_TOKEN'].filter(name => !process.env[name]?.trim());
if (missing.length) {
  console.error(`Missing required configuration: ${missing.join(', ')}`);
  process.exit(1);
}
const base = process.env.API_BASE_URL.replace(/\/+$/, '');
const token = process.env.MCP_API_TOKEN;
const serverInfo = { name: 'cables-mcp', version: '0.3.0' };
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
// The identifying tools: claim a job, answer it, give it back. Only the local (stdio) server offers them.
const registerIdentifying = server => {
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
};
// Viewing tools (read-only). They let a person ask a client such as Claude for a particular item and get
// a structured answer plus its photo, and browse boxes and what is in them. Nothing here changes data.
const registerViewing = server => {
const MAX_INLINE_PHOTO_BYTES = 4_000_000;
const json = value => ({ type: 'text', text: JSON.stringify(value, null, 2) });
const getJson = async path => (await request(path)).json();
const query = params => {
  const search = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== ''));
  return search.size ? `?${search}` : '';
};
// Many items have no name of their own: the kind ("Composite AV cable (RCA)") is the useful label.
const itemLabel = item => item.name || item.kind || item.result?.kind || null;
// What a person wants to know about an item, without the raw identification result.
const summary = (item, box) => ({
  id: item.id,
  name: itemLabel(item),
  kind: item.kind ?? null,
  status: item.status,
  disposition: item.disposition,
  box: box ? { id: box.id, code: box.code, label: box.label } : null,
  fields: (item.fields ?? []).map(({ label, value, unit }) => ({ label, value, ...(unit ? { unit } : {}) })),
  notes: item.notes || null,
  recommendation: item.result?.recommendation ?? null,
  confidence: item.result?.confidence ?? null,
  photo_count: item.photo_count ?? 0,
  created_at: item.created_at
});
// Boxes are context for an item, not the point of a search: if the server cannot list them (an API that does not let
// the agent token read boxes yet), items still work, just without box names.
const boxLookup = async ({ required = false } = {}) => {
  let boxes = [];
  try { boxes = (await getJson('/boxes')).boxes; } catch (error) { if (required) throw error; }
  return { boxes, byId: new Map(boxes.map(box => [box.id, box])) };
};
// A box can be named by its BOX-XXXX code (what is printed on the label), its id or part of its label.
const resolveBox = async (boxes, wanted) => {
  const text = wanted.trim();
  const found = boxes.find(box => box.id === text) ?? boxes.find(box => box.code === text.toUpperCase() || box.code === `BOX-${text.toUpperCase()}`)
    ?? boxes.filter(box => box.label.toLowerCase().includes(text.toLowerCase()));
  if (Array.isArray(found)) {
    if (found.length === 1) return found[0];
    throw new Error(found.length ? `More than one box matches "${text}": ${found.map(box => `${box.code} ${box.label}`).join('; ')}. Use the code.` : `No box matches "${text}". Use list_boxes to see them.`);
  }
  return found;
};
// Photos come back as images the client can show. A photo over the size cap is described instead, not sent.
const photoBlocks = async (item, limit) => {
  const paths = [];
  if (item.photo_count > 0) paths.push(`/items/${item.id}/photo`);
  for (const photoId of item.extra_photo_ids ?? []) paths.push(`/items/${item.id}/photos/${photoId}`);
  const blocks = [];
  for (const [index, path] of paths.slice(0, limit).entries()) {
    const label = `Photo ${index + 1} of ${paths.length} for item ${item.id}${itemLabel(item) ? ` (${itemLabel(item)})` : ''}`;
    try {
      const response = await request(path);
      const mimeType = response.headers.get('content-type')?.split(';')[0].trim();
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!mimeType?.startsWith('image/')) { blocks.push({ type: 'text', text: `${label}: not an image` }); continue; }
      if (bytes.length > MAX_INLINE_PHOTO_BYTES) { blocks.push({ type: 'text', text: `${label}: ${(bytes.length / 1e6).toFixed(1)} MB, too large to show here` }); continue; }
      blocks.push({ type: 'text', text: label }, { type: 'image', data: bytes.toString('base64'), mimeType });
    } catch (error) { blocks.push({ type: 'text', text: `${label}: could not be loaded (${error.message})` }); }
  }
  return blocks;
};
server.registerTool('search_items', {
  description: 'Find items the owner has catalogued (cables and other household things). Use this when someone asks for a particular item, for example "do I have a long USB-C cable" or "where is my XLR cable". query is plain text matched against the name, kind, notes and identified details (a few words work best). Optionally narrow by box (its BOX-XXXX code, or part of its label), disposition (undecided, keep, sell, donate, recycle or discard) or status (needs_review or confirmed). Returns each match as structured data (name, kind, fields, which box it is in, disposition, recommendation) and, for the best matches, its photo. If nothing matches, say so and offer to try different words rather than guessing.',
  inputSchema: {
    query: z.string().max(100).optional(),
    box: z.string().max(80).optional(),
    disposition: z.enum(['undecided', 'keep', 'sell', 'donate', 'recycle', 'discard']).optional(),
    status: z.enum(['needs_review', 'confirmed']).optional(),
    limit: z.number().int().min(1).max(20).default(5),
    photos: z.number().int().min(0).max(5).default(3).describe('How many of the best matches to include a photo for')
  }
}, async ({ query: text, box, disposition, status, limit, photos }) => {
  try {
    const { boxes, byId } = await boxLookup({ required: Boolean(box) });
    const wanted = box ? await resolveBox(boxes, box) : undefined;
    const { items } = await getJson(`/items${query({ q: text, box_id: wanted?.id, disposition, status, limit })}`);
    if (!items.length) return { content: [{ type: 'text', text: 'No items match.' }], structuredContent: { count: 0, items: [] } };
    const found = items.map(item => summary(item, byId.get(item.box_id)));
    const content = [json({ count: found.length, items: found })];
    for (const item of items.slice(0, photos)) content.push(...await photoBlocks(item, 1));
    return { content, structuredContent: { count: found.length, items: found } };
  } catch (error) { return failure(error); }
});
server.registerTool('get_item', {
  description: 'Show one item in full: its structured details (name, kind, every field with its unit, notes, the box it is in, disposition, the identification recommendation and confidence) and its photos, up to four. Use the id from search_items or get_box.',
  inputSchema: { id: z.string().min(1), photos: z.number().int().min(0).max(4).default(4) }
}, async ({ id, photos }) => {
  try {
    const item = await getJson(`/items/${encodeURIComponent(id)}`);
    const box = item.box_id ? await getJson(`/boxes/${encodeURIComponent(item.box_id)}`).catch(() => undefined) : undefined;
    const detail = { ...summary(item, box), reason: item.result?.recommendation?.reason ?? null, identification: { status: item.job_status ?? null, needs_human: item.result?.needs_human ?? null } };
    return { content: [json(detail), ...await photoBlocks(item, photos)], structuredContent: detail };
  } catch (error) { return failure(error); }
});
server.registerTool('list_boxes', {
  description: 'List the owner\'s boxes: code (the BOX-XXXX printed on the label), label, description and how many items are in each. Optionally filter by text in the label, description or code.',
  inputSchema: { query: z.string().max(100).optional() }
}, async ({ query: text }) => {
  try {
    const { boxes } = await getJson(`/boxes${query({ q: text })}`);
    const listed = boxes.map(({ id, code, label, description, item_ids: ids }) => ({ id, code, label, description: description || null, item_count: ids.length }));
    return { content: [json({ count: listed.length, boxes: listed })], structuredContent: { count: listed.length, boxes: listed } };
  } catch (error) { return failure(error); }
});
server.registerTool('get_box', {
  description: 'Show what is in one box: the box (code, label, description) and a structured summary of each item in it. Name the box by its BOX-XXXX code, its id or part of its label. Set photos to include a photo of the first few items.',
  inputSchema: { box: z.string().min(1).max(80), photos: z.number().int().min(0).max(5).default(0) }
}, async ({ box: wanted, photos }) => {
  try {
    const { boxes } = await boxLookup({ required: true });
    const box = await resolveBox(boxes, wanted);
    if (!box) throw new Error(`No box matches "${wanted}". Use list_boxes to see them.`);
    const items = box.item_ids.length ? (await getJson(`/items${query({ box_id: box.id, limit: 500 })}`)).items : [];
    const detail = { box: { id: box.id, code: box.code, label: box.label, description: box.description || null }, item_count: items.length, items: items.map(item => summary(item, box)) };
    const content = [json(detail)];
    for (const item of items.slice(0, photos)) content.push(...await photoBlocks(item, 1));
    return { content, structuredContent: detail };
  } catch (error) { return failure(error); }
});
};
if (process.env.MCP_TRANSPORT === 'http') {
  // HTTP mode, for clients that cannot launch a local program. Viewing tools only, on the loopback address, behind
  // its own secret, so a client never holds the API token. One short-lived server per request (no sessions).
  const secret = process.env.MCP_HTTP_SECRET?.trim();
  if (!secret || secret.length < 16) { console.error('HTTP mode needs MCP_HTTP_SECRET (at least 16 characters)'); process.exit(1); }
  const digest = value => createHash('sha256').update(value).digest();
  const host = process.env.MCP_HTTP_HOST || '127.0.0.1';
  const port = Number(process.env.MCP_HTTP_PORT ?? 8788);
  const allowedHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);
  const reply = (res, status, message) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message } }));
  const http = createServer(async (req, res) => {
    req.on('error', () => {});
    try {
      const url = new URL(req.url, 'http://local');
      if (url.pathname !== '/mcp') { req.resume(); return reply(res, 404, 'Not found'); }
      // A browser page on another site cannot talk to this: no Origin allowed, and the Host must be a loopback name.
      if (req.headers.origin) return reply(res, 403, 'Browser requests are not allowed');
      if (host === '127.0.0.1' && !allowedHosts.has((req.headers.host ?? '').replace(/:\d+$/, ''))) return reply(res, 403, 'Unexpected host');
      const given = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1] ?? '';
      if (!timingSafeEqual(digest(given), digest(secret))) return reply(res, 401, 'Missing or invalid token');
      if (req.method !== 'POST') return reply(res, 405, 'Use POST');
      let body = ''; for await (const chunk of req) { body += chunk; if (body.length > 1_000_000) return reply(res, 413, 'Too large'); }
      const server = new McpServer(serverInfo);
      registerViewing(server);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on('close', () => { transport.close(); server.close(); });
      await server.connect(transport);
      await transport.handleRequest(req, res, JSON.parse(body));
    } catch { if (!res.headersSent) reply(res, 400, 'Bad request'); else res.end(); }
  });
  http.listen(port, host, () => console.error(`cable-box MCP (viewing tools) on http://${host}:${http.address().port}/mcp`));
} else {
  const server = new McpServer(serverInfo);
  registerIdentifying(server);
  registerViewing(server);
  await server.connect(new StdioServerTransport());
}
