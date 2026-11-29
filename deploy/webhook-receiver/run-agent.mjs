// The command the webhook receiver runs: starts Claude Code headless with only the cable-box MCP tools,
// so it claims the queued jobs, looks at the photos and submits results.
// Environment: AGENT_MCP_CONFIG (path to an MCP config file naming the cable-box server, kept out of git),
// AGENT_MODEL (optional), AGENT_TIMEOUT_MS (optional, default 10 minutes).
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';

const config = process.env.AGENT_MCP_CONFIG;
if (!config) { console.error('AGENT_MCP_CONFIG is required'); process.exit(2); }
const prompt = await readFile(new URL('./agent-prompt.md', import.meta.url), 'utf8');
const tools = ['claim_jobs', 'submit_result', 'release_job', 'fail_job'].map(name => `mcp__cable-box__${name}`);
const args = ['-p', prompt, '--mcp-config', config, '--strict-mcp-config', '--allowedTools', ...tools, '--output-format', 'text'];
if (process.env.AGENT_MODEL) args.push('--model', process.env.AGENT_MODEL);

const child = spawn('claude', args, { stdio: ['ignore', 'inherit', 'inherit'], shell: process.platform === 'win32' && false });
const timer = setTimeout(() => { console.error('agent timed out'); child.kill(); }, Number(process.env.AGENT_TIMEOUT_MS ?? 600000));
child.on('error', error => { console.error(`could not start claude: ${error.message}`); process.exit(1); });
child.on('close', code => { clearTimeout(timer); process.exit(code ?? 1); });
