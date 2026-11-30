# Cable box MCP server

A local stdio MCP server that lets an agent identify queued cable photos through the API. It requires Node 22 and API access.

## Run

Install the pinned dependencies with `npm ci` in this directory, then set `API_BASE_URL` to the API's base URL and `MCP_API_TOKEN` to the agent bearer token. Start with `npm start`. Both variables are required. Keep the token private and do not commit an `.env` file.

For Claude Code, replace the placeholders with your API URL, token and absolute path to this directory:

```sh
claude mcp add --transport stdio --env API_BASE_URL=https://api.example.invalid --env MCP_API_TOKEN=YOUR_AGENT_TOKEN cable-box -- node /path/to/cable-box/services/mcp/src/server.mjs
```

## Tools

- `claim_jobs`: claim up to 10 jobs (default 5), returning job IDs and photos (and the owner's hint, when they asked for another look). Each job comes with its main photo and up to three more photos of the same item.
- `submit_result`: submit an identification result; API validation errors are returned for correction and resubmission.
- `release_job`: return a claimed job to the queue when it cannot be completed.
- `fail_job`: mark a claimed job as failed with a short reason when no one could identify the photo (corrupt, not a cable at all). The owner sees the reason and can retry.

Unknown facts may be omitted or set to null where the contract permits. Use `needs_human` status when unsure. The result includes its own `job_id`; it must match the claimed job.

## Test

Run `npm test` in this directory. Tests use an in-process fake API and generated image bytes; no real photos or external API are needed.
