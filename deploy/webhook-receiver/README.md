# Example identification webhook receiver

Requires Node 22. Set these environment variables before starting:

- `IDENTIFY_WEBHOOK_SECRET`: the same shared secret configured on the API; required.
- `AGENT_COMMAND`: executable and arguments separated by spaces; required. No shell or quoting is supported. The command should start the MCP agent, which calls `claim_jobs`.
- `PORT`: listening port; defaults to `8787`.
- `BIND_ADDRESS`: listening interface; defaults to the loopback interface. Set it appropriately if the API runs on another machine.

Run `node deploy/webhook-receiver/receiver.mjs` and configure the API's webhook URL to use the receiver's `/hook` path. The receiver accepts signed JSON nudges, starts at most one agent process, and coalesces requests received while it runs into one subsequent run.

Run tests with `node --test deploy/webhook-receiver/`.

## Running the agent: Identify now end to end

`run-agent.mjs` is a ready-made `AGENT_COMMAND`. It starts Claude Code headless (`claude -p`) with only the four cable-box MCP tools, following `agent-prompt.md`: claim the queued jobs, look at the photos, submit results. It needs Claude Code signed in on the machine (for unattended use run `claude setup-token`) and an MCP config file that names the cable-box server (see `services/mcp/README.md`). Use an absolute path to a Node 22 `node.exe` as the MCP command, because a background process may not have the same PATH as your shell.

On Windows, `start-agent-runner.ps1` starts the receiver and, if the PC cannot reach the API directly, an SSH tunnel. The server's `.env` then needs `IDENTIFY_WEBHOOK_URL=http://<this PC's address>:8787/hook` and the same `IDENTIFY_WEBHOOK_SECRET`. Tapping Identify now in the app (or switching on automatic identification in Settings) takes a few seconds to a minute to produce a result.

## Keeping it running: the tray icon

`tray.ps1` does what `start-agent-runner.ps1` does, and keeps it alive. It puts a coloured dot in the Windows notification area: green when the receiver and the tunnel are both listening, amber when one is, red when neither is, grey when you stopped it. Every five seconds it starts whichever has stopped, so the tunnel comes back after the server reboots. The menu has Stop/Start, Restart and Open log folder, and shows the last activity and, when Claude Code warns about it, when the sign-in ends.

```powershell
powershell -File deploy/webhook-receiver/tray.ps1 -SshHost <ssh alias of the server> -NodePath <path to node.exe, Node 22>
```

With the tray running, the MCP viewing server is also available at `http://127.0.0.1:8788/mcp` (secret in `tmp/agent/viewer-secret.txt`), for clients that cannot launch a local program; see `services/mcp/README.md`. Use `-NoViewer` to skip it. The dot also turns amber when the viewer is down.

Add `-InstallStartup` once to put a shortcut in your Startup folder, so it starts at every sign-in. Use `-NoTunnel` when the PC reaches the API directly. Only one tray runs at a time.
