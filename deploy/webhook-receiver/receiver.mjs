import { createServer } from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function createReceiver({ secret, command }) {
  if (!secret || !command?.trim()) throw new Error('IDENTIFY_WEBHOOK_SECRET and AGENT_COMMAND are required');
  const [program, ...args] = command.trim().split(/\s+/);
  let running = false, pending = false;
  function run() {
    running = true;
    console.log('agent started');
    const child = spawn(program, args, { stdio: ['ignore', 'inherit', 'inherit'] });
    child.on('error', () => console.log('agent spawn failed'));
    child.on('close', () => {
      console.log('agent finished');
      running = false;
      if (pending) { pending = false; run(); }
    });
  }
  return createServer((req, res) => {
    const reply = (status, event) => { console.log(event); res.writeHead(status).end(); };
    if (req.url !== '/hook') return reply(404, 'request rejected: path');
    if (req.method !== 'POST') return reply(405, 'request rejected: method');
    const chunks = [];
    let size = 0, tooLarge = false;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 16 * 1024) {
        if (!tooLarge) { tooLarge = true; reply(413, 'request rejected: size'); }
      } else if (!tooLarge) chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return;
      const timestamp = req.headers['x-cables-timestamp'];
      const signature = req.headers['x-cables-signature'];
      const now = Date.now() / 1000;
      if (typeof timestamp !== 'string' || !/^\d+$/.test(timestamp) ||
          now - Number(timestamp) > 300 || Number(timestamp) - now > 60 ||
          typeof signature !== 'string' || !/^sha256=[0-9a-f]{64}$/.test(signature)) {
        return reply(401, 'request rejected: authentication');
      }
      const body = Buffer.concat(chunks);
      const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest();
      const supplied = Buffer.from(signature.slice(7), 'hex');
      if (!timingSafeEqual(expected, supplied)) return reply(401, 'request rejected: authentication');
      try { JSON.parse(body.toString('utf8')); } catch { return reply(400, 'request rejected: json'); }
      if (running) pending = true;
      else run();
      reply(202, 'request accepted');
    });
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const server = createReceiver({ secret: process.env.IDENTIFY_WEBHOOK_SECRET, command: process.env.AGENT_COMMAND });
  server.listen(Number(process.env.PORT ?? 8787), process.env.BIND_ADDRESS ?? '127.0.0.1', () => console.log('receiver listening'));
}
