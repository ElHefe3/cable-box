# Cable box MCP server

A local stdio MCP server with two jobs: it lets an agent identify queued cable photos through the API, and it lets a person ask a client such as Claude about their items and boxes. It requires Node 22 and API access.

## Run

Install the pinned dependencies with `npm ci` in this directory, then set `API_BASE_URL` to the API's base URL and `MCP_API_TOKEN` to the agent bearer token. Start with `npm start`. Both variables are required. Keep the token private and do not commit an `.env` file.

For Claude Code, replace the placeholders with your API URL, token and absolute path to this directory:

```sh
claude mcp add --transport stdio --env API_BASE_URL=https://api.example.invalid --env MCP_API_TOKEN=YOUR_AGENT_TOKEN cable-box -- node /path/to/cable-box/services/mcp/src/server.mjs
```

## Tools

### Viewing (read-only)

These answer questions like "do I have a long XLR cable?" or "what is in BOX-AB23?". They never change anything: they only read items, boxes and photos.

- `search_items`: find items by text (name, kind, notes and identified details), optionally narrowed by box (code or part of the label), disposition or status. Returns each match as structured data (name, kind, fields with units, box, disposition, recommendation, confidence) and the photo of the best matches (`photos`, default 3).
- `get_item`: one item in full, with up to four photos and the box it is in.
- `list_boxes`: boxes with their `BOX-XXXX` code, label, description and item count.
- `get_box`: what is in one box, named by code, id or part of the label. `photos` adds a photo of the first few items.

Results come back as text (JSON) and `structuredContent`, with photos as MCP image blocks. A photo over 4 MB is described instead of sent. The viewing tools need the API that allows the agent token to read boxes (decl-srl).

### Identifying

- `claim_jobs`: claim up to 10 jobs (default 5), returning job IDs and photos (and the owner's hint, when they asked for another look). Each job comes with its main photo and up to three more photos of the same item.
- `submit_result`: submit an identification result; API validation errors are returned for correction and resubmission.
- `release_job`: return a claimed job to the queue when it cannot be completed.
- `fail_job`: mark a claimed job as failed with a short reason when no one could identify the photo (corrupt, not a cable at all). The owner sees the reason and can retry.

Unknown facts may be omitted or set to null where the contract permits. Use `needs_human` status when unsure. The result includes its own `job_id`; it must match the claimed job.

## Set up viewing in a client

You need the API address and the agent token (`MCP_API_TOKEN` on the server). Treat the token like a password: it can read every item and photo and answer identification jobs.

Claude Code, for you only (replace the three placeholders; use the absolute path to a Node 22 `node.exe` on Windows):

```sh
claude mcp add --scope user --transport stdio --env API_BASE_URL=YOUR_API_URL --env MCP_API_TOKEN=YOUR_AGENT_TOKEN cable-box -- /path/to/node22 /path/to/cable-box/services/mcp/src/server.mjs
```

Claude Desktop: add this under `mcpServers` in `claude_desktop_config.json` (Settings, Developer, Edit config), then restart the app:

```json
"cable-box": {
  "command": "C:/path/to/node22/node.exe",
  "args": ["C:/path/to/cable-box/services/mcp/src/server.mjs"],
  "env": { "API_BASE_URL": "YOUR_API_URL", "MCP_API_TOKEN": "YOUR_AGENT_TOKEN" }
}
```

Then ask, for example: "Do I have a long USB-C cable?", "Show me my XLR cable", "What is in BOX-AB23?". If the API is only reachable through the SSH tunnel (`deploy/webhook-receiver/tray.ps1`), use `http://127.0.0.1:3031` as the address and keep the tray running.

The unattended identification runner (`deploy/webhook-receiver/run-agent.mjs`) only allows the four identifying tools, so it cannot use the viewing tools.

## Test

Run `npm test` in this directory. Tests use an in-process fake API and generated image bytes; no real photos or external API are needed.
