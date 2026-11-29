import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createDevServer } from "./serve.mjs";

async function until(check) {
  for (let attempt = 0; attempt < 600; attempt++) {
    const result = await check();
    if (result) return result;
    await delay(50);
  }
  throw new Error("Timed out waiting for browser state: " + String(check).replace(/\s+/g, " ").slice(0, 240));
}

test("box flows in Chrome", { timeout: 90000 }, async (t) => {
  const server = createDevServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const scratch = fileURLToPath(new URL("../../../../docs/design/tmp/", import.meta.url));
  await mkdir(scratch, { recursive: true });
  const profile = await mkdtemp(resolve(scratch, "shell-chrome-"));
  const chrome = spawn(process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", [
    "--headless", "--no-sandbox", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--disable-background-networking", "--disable-component-update", "--disable-sync",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { windowsHide: true, stdio: process.env.CI ? ["ignore", "ignore", "inherit"] : "ignore" });
  let launchError;
  const closed = new Promise((resolve) => chrome.once("close", resolve));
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
    try {
      return (await readFile(resolve(profile, "DevToolsActivePort"), "utf8")).split(/\r?\n/)[0];
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  });
  const [tab] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await once(socket, "open");
  let id = 0;
  const commands = new Map();
  const exceptions = [];
  socket.addEventListener("close", () => {
    for (const { reject } of commands.values()) reject(new Error("Chrome disconnected"));
  });
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === "Runtime.exceptionThrown") exceptions.push(message.params.exceptionDetails);
    if (message.id) {
      const { resolve, reject } = commands.get(message.id);
      commands.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    commands.set(++id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression, returnByValue: true, awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const click = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const view = (title) => until(() => evaluate(`document.querySelector("h1")?.textContent === ${JSON.stringify(title)}`));
  const navigate = (path, base = origin) => send("Page.navigate", { url: base + path });
  const back = async (title) => {
    const { currentIndex, entries } = await send("Page.getNavigationHistory");
    await send("Page.navigateToHistoryEntry", { entryId: entries[currentIndex - 1].id });
    await view(title);
  };
  const contains = (selector, message) => until(() => evaluate(
    `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(message)})`,
  ));
  const selectPhoto = async () => {
    const { root } = await send("DOM.getDocument");
    const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector: "#pick" });
    await send("DOM.setFileInputFiles", {
      nodeId, files: [fileURLToPath(new URL("./cable.svg", import.meta.url))],
    });
  };
  const screenshot = async (name, evidence = "foundation") => {
    const layout = await evaluate(`({
      width: innerWidth, height: innerHeight, documentWidth: document.documentElement.scrollWidth,
      mainWidth: document.querySelector("main").scrollWidth,
      theme: getComputedStyle(document.documentElement).colorScheme,
      minTarget: Math.min(...Array.from(document.querySelectorAll("button"), (button) => {
        const { width, height } = button.getBoundingClientRect();
        return width && height ? Math.min(width, height) : Infinity;
      }))
    })`);
    assert.deepEqual([layout.width, layout.height, layout.documentWidth, layout.mainWidth, layout.theme],
      [viewport.width, viewport.height, viewport.width, viewport.width, viewport.theme], name);
    assert.ok(layout.minTarget >= 48, `${name} has an undersized touch target`);
    const selection = process.env.CABLES_SCREENSHOTS;
    if (selection !== "1" && selection !== evidence) return;
    const folder = fileURLToPath(new URL(`../../../../docs/design/screens/${evidence}/`, import.meta.url));
    await mkdir(folder, { recursive: true });
    await until(() => evaluate("Array.from(document.images).every((img) => img.complete && img.naturalWidth > 0)"));
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    const image = Buffer.from(data, "base64");
    assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [viewport.width, viewport.height]);
    await writeFile(resolve(folder, `${name}-${viewport.width}x${viewport.height}-${viewport.theme}.png`), image);
  };
  let viewport;
  await send("Runtime.enable");
  await send("Page.enable");
  await send("DOM.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });

  for (const [width, height] of [[360, 800], [412, 915]]) {
    for (const theme of ['light', 'dark']) {
      viewport = { width, height, theme };
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
      await navigate('/?fixture=all');
      await contains('main', 'USB-C cable');
      await click('[data-tab="boxes"]'); await view('Boxes'); await contains('main', 'Desk cables');
      if (width === 360 && theme === 'light') {
        const result = await evaluate(`(async () => {
          if (!window.BarcodeDetector || !(await BarcodeDetector.getSupportedFormats()).includes('qr_code')) return 'unsupported';
          const {encodeQr}=await import('/qr.mjs'); const payload='cables://box/BOX-7K3M', m=encodeQr(payload), canvas=document.createElement('canvas');
          canvas.width=canvas.height=(m.length+8)*8; const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='black';
          m.forEach((row,y)=>row.forEach((v,x)=>{if(v)ctx.fillRect((x+4)*8,(y+4)*8,8,8)}));
          return (await new BarcodeDetector({formats:['qr_code']}).detect(canvas))[0]?.rawValue ?? 'no result';
        })()`);
        if (result === 'unsupported') t.diagnostic('Chrome BarcodeDetector QR decoding unavailable');
        else assert.equal(result, 'cables://box/BOX-7K3M');
      }
      await screenshot('list', 'boxes');
      await evaluate(`window.BarcodeDetector = class { async detect() { return []; } }; navigator.mediaDevices.getUserMedia = async () => { throw Object.assign(new Error(), {name:'NotAllowedError'}); }`);
      await click('[data-open="scan"]'); await view('Scan box QR'); await contains('main', 'Camera permission denied'); await screenshot('scan-denied', 'box-qr');
      await evaluate(`document.querySelector('#manual-box-code').value='ZZZZ'; document.querySelector('form').requestSubmit()`); await contains('main','Box not found'); await screenshot('scan-not-found','box-qr');
      await evaluate(`document.querySelector('#manual-box-code').value='7k3m'; document.querySelector('form').requestSubmit()`); await view('Box details'); await contains('main','Desk cables');
      await back('Boxes');
      await evaluate(`navigator.mediaDevices.getUserMedia = async () => new MediaStream(); HTMLMediaElement.prototype.play = async () => {};`);
      await click('[data-open="scan"]'); await view('Scan box QR'); await contains('main','Point the camera'); await screenshot('scan-scanning','box-qr'); await back('Boxes');
      await evaluate(`window.BarcodeDetector = class { async detect() { return [{rawValue:'cables://box/BOX-7K3M'}]; } }`);
      await click('[data-open="scan"]'); await view('Box details'); await contains('main', 'Desk cables'); await back('Boxes');
      await click('[data-open="create-box"]'); await view('Create box'); await screenshot('create', 'boxes');
      await evaluate(`document.querySelector('#box-name').value='Workshop'; document.querySelector('form').requestSubmit()`);
      await until(() => evaluate(`document.querySelector('dialog[open]')?.textContent.includes('Workshop')`));
      await screenshot('created', 'boxes');
      assert.equal(await evaluate(`document.activeElement.textContent`), 'Print label now');
      await click('dialog button:last-child'); await delay(200); await contains('main', 'Workshop');
      await evaluate(`Array.from(document.querySelectorAll('[data-open="box"]')).find(b => b.textContent.includes('Workshop')).click()`);
      await view('Box details'); await screenshot('detail-empty', 'boxes');
      await click('[data-open="add-items"]'); await view('Add items'); await screenshot('add', 'boxes');
      await click('main button'); await view('Box details'); await contains('main', 'Unknown item');
      await screenshot('detail', 'boxes');
      await click('[data-open="move-item"]'); await view('Move to box'); await screenshot('move', 'boxes');
      await evaluate(`Array.from(document.querySelectorAll('main button')).find(b => b.textContent === 'Desk cables').click()`);
      await view('Box details'); await contains('main', 'No items in this box');
      await back('Boxes');
      await evaluate(`Array.from(document.querySelectorAll('[data-open="box"]')).find(b => b.textContent.includes('Desk cables')).click()`);
      await view('Box details'); await contains('main', 'Unknown item');
      await click('[data-open="move-item"]'); await view('Move to box'); await click('main button');
      await view('Box details');
      await navigate('/?fixture=all'); await contains('main', 'USB-C cable');
      await click('[data-open="item"]'); await view('Item details'); await contains('main', 'Add to box'); await screenshot('item-detail', 'boxes');
      await click('[data-open="move-item"]'); await view('Move to box');
      await click('[data-tab="boxes"]'); await view('Boxes');
      await click('[data-open="create-box"]'); await view('Create box');
      await evaluate(`document.querySelector('#box-name').value='Spare box'; document.querySelector('form').requestSubmit()`);
      await until(() => evaluate(`document.querySelector('dialog[open]')?.textContent.includes('Spare box')`));
      await click('dialog .cables-button--primary'); await view('Box QR label');
      await contains('main', 'Save label'); await screenshot('label', 'box-qr');
      assert.equal(await evaluate(`document.querySelector('.label-preview svg') !== null`), true);

      if (width === 360 && theme === 'light') {
        const fallback = await evaluate(`(async () => {
          const {mountLabel}=await import('/screens/label-scan.mjs'); let saved;
          const api={printLabel:async()=>{throw Object.assign(new Error(),{code:'NOT_IMPLEMENTED'})},saveLabel:async(svg,layout)=>{saved={svg,layout}}};
          const root=mountLabel({label:'Desk',code:'BOX-7K3M'},api);document.body.append(root);
          root.querySelector('select').value='sheet';await root.querySelector('button').onclick();
          const result={layout:saved?.layout,svg:saved?.svg.startsWith('<svg'),text:root.querySelector('button').textContent};root.remove();return result;
        })()`);
        assert.deepEqual(fallback,{layout:'sheet',svg:true,text:'Save label'});
      }

      await navigate('/?fixture=all'); await contains('main', 'USB-C cable');
      await click('[data-tab="boxes"]'); await view('Boxes'); await click('[data-open="create-box"]');
      await evaluate(`document.querySelector('#box-name').value='Back test'; document.querySelector('form').requestSubmit()`);
      await until(() => evaluate(`document.querySelector('dialog[open]')?.textContent.includes('Back test')`));
      await evaluate('history.back()'); await until(() => evaluate(`!document.querySelector('dialog')`));
      await view('Boxes'); await contains('main', 'Back test');
      await navigate('/?fixture=offline'); await contains('main', 'Unknown item');
      await click('[data-tab="boxes"]'); await view('Boxes'); await contains('main', 'Needs a connection to get the box code');
      assert.equal(await evaluate(`document.querySelector('[data-open="create-box"]').disabled`), true);
      await screenshot('offline', 'boxes');
    }
  }
  assert.deepEqual(exceptions, []);
});
