# Example identification webhook receiver

Requires Node 22. Set these environment variables before starting:

- `IDENTIFY_WEBHOOK_SECRET`: the same shared secret configured on the API; required.
- `AGENT_COMMAND`: executable and arguments separated by spaces; required. No shell or quoting is supported. The command should start the MCP agent, which calls `claim_jobs`.
- `PORT`: listening port; defaults to `8787`.
- `BIND_ADDRESS`: listening interface; defaults to the loopback interface. Set it appropriately if the API runs on another machine.

Run `node deploy/webhook-receiver/receiver.mjs` and configure the API's webhook URL to use the receiver's `/hook` path. The receiver accepts signed JSON nudges, starts at most one agent process, and coalesces requests received while it runs into one subsequent run.

Run tests with `node --test deploy/webhook-receiver/`.
