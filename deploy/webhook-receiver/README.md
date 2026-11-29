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
