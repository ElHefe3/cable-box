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

### HTTP mode, for clients that cannot launch a local program

Some clients (Codex Desktop chats, for one) fail to start a local stdio server inside their sandbox. HTTP mode runs the server once, on its own, and the client connects to an address instead.

- Start it with `MCP_TRANSPORT=http` plus `API_BASE_URL`, `MCP_API_TOKEN` and `MCP_HTTP_SECRET` (a random string of at least 16 characters; the tray makes one in `tmp/agent/viewer-secret.txt`). `MCP_HTTP_PORT` defaults to 8788 and `MCP_HTTP_HOST` to 127.0.0.1.
- It serves only the four viewing tools at `/mcp`. The identifying tools are not offered over HTTP.
- Clients send `Authorization: Bearer <MCP_HTTP_SECRET>`. They never see the API token, which stays in the server's environment.
- It refuses requests with an `Origin` header (browser pages), a `Host` other than a loopback name, and a wrong or missing secret. Keep it on the loopback address; do not put it on a network without adding TLS.
- Each request is independent (no sessions).

`deploy/webhook-receiver/tray.ps1` starts it next to the tunnel and restarts it if it stops. Register it in a client:

```powershell
# Codex: put the secret in a user environment variable, then register the address. Restart Codex afterwards.
[Environment]::SetEnvironmentVariable('CABLE_BOX_VIEW_SECRET', (Get-Content tmpgentiewer-secret.txt -Raw).Trim(), 'User')
codex mcp add cable-box-view --url http://127.0.0.1:8788/mcp --bearer-token-env-var CABLE_BOX_VIEW_SECRET
```

```powershell
# Claude Code
claude mcp add --scope user --transport http --header "Authorization: Bearer YOUR_VIEW_SECRET" cable-box-view http://127.0.0.1:8788/mcp
```

### A prompt to have an agent set it up

Paste this into Claude Code (or another agent that can run commands) on the computer where you want to ask about your items. It never needs the token in the prompt: the agent asks you for it.

````text
Set up the cable-box MCP server so I can ask you about my items and boxes.

1. Check that Node 22 or newer is installed (`node -v`) and find its absolute path. If it is older, find a Node 22 install and use that path instead.
2. If you do not have the cable-box repository, ask me where it is or clone it; the server is services/mcp/src/server.mjs. Run `npm ci` in services/mcp.
3. Ask me for two values: the API address (API_BASE_URL) and the agent token (MCP_API_TOKEN). Do not guess them, do not read them from other projects, do not print the token back, and do not write it into any file that is committed to git.
4. Register the server for my user only, with the absolute Node path:
   claude mcp add --scope user --transport stdio --env API_BASE_URL=<address> --env MCP_API_TOKEN=<token> cable-box -- <absolute path to node> <absolute path to services/mcp/src/server.mjs>
   (For Claude Desktop, add the same command, args and env under mcpServers in claude_desktop_config.json instead, and tell me to restart the app.)
5. Check it works: run `claude mcp list` and confirm cable-box is connected, then call list_boxes and search_items with a short query. Tell me what you found, and stop and report the exact error if anything fails. If the API address is http://127.0.0.1:3031 the SSH tunnel must be running; say so if the connection is refused.
6. These tools only read. Do not call claim_jobs, submit_result, release_job or fail_job unless I ask.
````

The HTTP address above reaches only this PC. For another PC, use the stdio setup there, or run the tray there.

The unattended identification runner (`deploy/webhook-receiver/run-agent.mjs`) only allows the four identifying tools, so it cannot use the viewing tools.

## Test

Run `npm test` in this directory. Tests use an in-process fake API and generated image bytes; no real photos or external API are needed.
