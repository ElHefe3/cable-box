// Starts headless Chrome against the dev server and returns small helpers for browser tests.
// Chrome is slow to start on CI runners, so waits are generous.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { createDevServer } from "./serve.mjs";

export async function until(check, label = "browser state") {
  for (let attempt = 0; attempt < 600; attempt++) {
    const result = await check();
    if (result) return result;
    await delay(50);
  }
  throw new Error(`Timed out waiting for ${label}: ${String(check).replace(/\s+/g, " ").slice(0, 200)}`);
}

export async function openBrowser(t, { width = 360, height = 800, scale = 1 } = {}) {
  const server = createDevServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const scratch = fileURLToPath(new URL("../../../../docs/design/tmp/", import.meta.url));
  await mkdir(scratch, { recursive: true });
  const profile = await mkdtemp(resolve(scratch, "harness-chrome-"));
  const chrome = spawn(process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", [
    "--headless", "--no-sandbox", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--disable-background-networking", "--disable-component-update", "--disable-sync",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { windowsHide: true, stdio: process.env.CI ? ["ignore", "ignore", "inherit"] : "ignore" });
  let launchError;
  const closed = new Promise((done) => chrome.once("close", done));
  chrome.on("error", (error) => { launchError = error; });
  let socket;
  t.after(async () => {
    socket?.close();
    chrome.kill();
    await Promise.race([closed, delay(2000)]);
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const port = await until(async () => {
    if (launchError) throw launchError;
    try { return (await readFile(resolve(profile, "DevToolsActivePort"), "utf8")).split(/\r?\n/)[0]; }
    catch (error) { if (!["ENOENT", "EBUSY", "EPERM"].includes(error.code)) throw error; }
  }, "Chrome to start");
  const [tab] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await once(socket, "open");
  let id = 0;
  const commands = new Map();
  const exceptions = [];
  socket.addEventListener("close", () => { for (const { reject } of commands.values()) reject(new Error("Chrome disconnected")); });
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === "Runtime.exceptionThrown") exceptions.push(message.params.exceptionDetails);
    if (message.id) {
      const { resolve: ok, reject } = commands.get(message.id);
      commands.delete(message.id);
      if (message.error) reject(new Error(message.error.message)); else ok(message.result);
    }
  });
  const send = (method, params = {}) => new Promise((ok, reject) => {
    commands.set(++id, { resolve: ok, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("DOM.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: true });
  return {
    origin, send, evaluate, exceptions,
    navigate: (path) => send("Page.navigate", { url: origin + path }),
    click: (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`),
    heading: () => evaluate(`document.querySelector("h1")?.textContent ?? ""`),
    view: (title) => until(() => evaluate(`document.querySelector("h1")?.textContent === ${JSON.stringify(title)}`), `heading "${title}"`),
    contains: (selector, text) => until(() => evaluate(
      `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(text)})`), `"${text}" in ${selector}`),
    until,
  };
}
