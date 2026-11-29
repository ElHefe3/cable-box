// End-to-end check against a REAL running API (not part of `npm test`).
// Usage: API_BASE_URL=http://localhost:3055 MCP_API_TOKEN=... PAIRING_CODE=... node test/e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createHash } from "node:crypto";

const base = process.env.API_BASE_URL;
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const json = (r) => r.json();

// Phone side: pair, then upload three photos.
const paired = await fetch(`${base}/pairing/redeem`, {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ code: process.env.PAIRING_CODE, name: "e2e phone" }),
}).then(json);
const phone = { Authorization: `Bearer ${paired.token}` };
const jobs = [];
for (let i = 0; i < 3; i++) {
  const body = Buffer.concat([png, Buffer.from([i])]); // distinct bytes per photo
  const res = await fetch(`${base}/uploads`, {
    method: "POST", body,
    headers: { ...phone, "Idempotency-Key": crypto.randomUUID(), "X-Content-SHA256": createHash("sha256").update(body).digest("hex"), "Content-Type": "image/png" },
  });
  jobs.push(await res.json());
}
console.log("uploaded", jobs.length, "photos");

// Agent side: through the real MCP server process.
const client = new Client({ name: "e2e-agent", version: "0" });
await client.connect(new StdioClientTransport({
  command: process.execPath, args: ["src/server.mjs"],
  env: { ...process.env, API_BASE_URL: base, MCP_API_TOKEN: process.env.MCP_API_TOKEN },
}));
console.log("tools:", (await client.listTools()).tools.map((t) => t.name).join(", "));
const claimed = await client.callTool({ name: "claim_jobs", arguments: { limit: 5 } });
const ids = claimed.content.filter((c) => c.type === "text").flatMap((c) => c.text.match(/[0-9a-f]{8}-[0-9a-f-]{27}/g) ?? []);
const unique = [...new Set(ids)];
console.log("claimed", unique.length, "images:", claimed.content.filter((c) => c.type === "image").length);

for (const id of unique) {
  const r = await client.callTool({ name: "submit_result", arguments: { job_id: id, result: {
    job_id: id, status: "identified", confidence: 0.8,
    kind: "USB cable", fields: [{ key: "connectors", label: "Connectors", type: "list", value: ["USB-A", "USB-C"] }, { key: "standard", label: "Likely standard", value: "USB 2.0" }],
    recommendation: { action: "keep", reason: "Looks intact." },
  } } });
  if (r.isError) throw new Error("submit failed: " + JSON.stringify(r.content));
}
const bad = await client.callTool({ name: "submit_result", arguments: { job_id: unique[0], result: { job_id: unique[0], status: "identified" } } });
console.log("resubmit after completion is an error:", Boolean(bad.isError));
await client.close();

// Phone side again: the results are visible.
const items = await fetch(`${base}/items`, { headers: phone }).then(json);
const withResult = items.items.filter((i) => i.result?.recommendation?.action === "keep");
console.log("items with results on the phone:", withResult.length, "of", items.items.length);
if (withResult.length !== unique.length || unique.length !== 3) { console.error("FAIL"); process.exit(1); }
console.log("PASS");
