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

test("mobile shell and capture spike in Chrome", { timeout: 90000 }, async (t) => {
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

  await navigate("/?fixture=all");
  await contains("main", "USB-C cable");
  assert.equal(await evaluate("typeof window.__TAURI__"), "undefined");
  await view("Items");
  await contains("cables-sync-indicator", "3 uploads pending");
  await click("cables-sync-indicator button");
  for (const label of ["Waiting to upload", "Uploading", "Upload failed", "Identifying", "Needs review", "Reviewed", "Upload failed. Check your connection and retry upload."]) {
    await contains("#outbox", label);
  }
  await click("#back");
  await view("Items");
  // A short screen so the (now compact) list scrolls.
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 520, deviceScaleFactor: 1, mobile: true });
  await evaluate(`document.querySelector("main").scrollTop = 120`);
  const scroll = await evaluate(`document.querySelector("main").scrollTop`);
  assert.ok(scroll > 0);
  await evaluate(`const row = document.querySelector('[data-open="review"]'); row.focus({ preventScroll: true }); row.click()`);
  await view("Review item");
  await click('[data-tab="boxes"]');
  await view("Boxes");
  await click('[data-open="box"]');
  await view("Box details");
  await click('[data-tab="items"]');
  await view("Review item");
  await click('[data-open="capture"]');
  await view("Capture");
  await click("cables-sync-indicator button");
  await view("Uploads and identification");
  await click("#back");
  await view("Capture");
  await back("Review item");
  await back("Items");
  assert.equal(await evaluate("document.activeElement.dataset.open"), "review");
  await until(async () => (await evaluate(`document.querySelector("main").scrollTop`)) === scroll);
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
  await click('[data-tab="boxes"]');
  await view("Box details");
  await back("Boxes");
  await back("Items");

  await navigate("/?fixture=empty");
  await view("Items");
  await contains("main", "No items yet");
  await click('[data-open="capture"]');
  await view("Capture");
  await selectPhoto();
  await contains("#capture-message", "Saved on this phone");
  assert.equal(await evaluate(`document.querySelector("#pick").value`), "");
  await click("cables-sync-indicator button");
  await contains("#outbox", "Identifying");
  socket.addEventListener("message", ({ data }) => { if (JSON.parse(data).method === "Page.javascriptDialogOpening") void send("Page.handleJavaScriptDialog", { accept: true }); });
  await click('[data-open="settings"]');
  await click('[data-open="pair"]');
  await contains("main", "Phone paired");
  await click("#forget");
  await contains("main", "One-time code");
  await back("Settings");
  await back("Uploads and identification");
  await contains("#upload-message", "Uploads wait for pairing");
  await click('[data-open="settings"]');
  await click('[data-open="pair"]');
  await evaluate(`document.querySelector("#pair-url").value = "https://example.invalid"; document.querySelector("#pair-code").value = " abc "; document.querySelector("form").requestSubmit()`);
  await contains("main", "Phone paired");
  await back("Settings");
  await back("Uploads and identification");
  await click("#flush");
  await contains("#upload-message", "0 uploaded");
  await contains("#outbox", "Identifying");
  await navigate("/?fixture=offline");
  await contains("cables-sync-indicator", "Offline");
  await click("cables-sync-indicator button");
  await click("#flush");
  await contains("#outbox", "Upload failed. Check your connection and retry upload.");
  await contains("cables-sync-indicator", "1 upload pending");
  await click("#flush");
  await contains("#outbox", "2 attempts");

  const press = (label) => evaluate(`Array.from(document.querySelectorAll("button")).find(b => b.textContent === ${JSON.stringify(label)}).click()`);
  await navigate('/?fixture=review_dark');
  await contains('main', 'Unknown item');
  await click('[data-open="review"]');
  await contains('main', 'Needs your check');
  await contains('main', 'The photo is too dark.');
  await contains('main', 'The agent will look again');
  assert.equal(await evaluate(`document.querySelector('.photo-section input[capture="environment"]') !== null`), true);
  for (const [fixture, text] of [["review_keep", "AI suggestion"], ["review_human", "Check the other connector"], ["review_unknown", "identify this item"], ["review_no_reason", "No reason was provided"], ["review_offline", "Connect to save changes"]]) {
    await navigate(`/?fixture=${fixture}`);
    await contains("main", fixture === "review_unknown" || fixture === "review_human" ? "Unknown item" : "USB-C cable");
    await click('[data-open="review"]');
    await contains("main", text);
    if (fixture === "review_offline") assert.equal(await evaluate(`Array.from(document.querySelectorAll("#screen-actions button")).every(b => b.disabled)`), true);
  }
  await navigate("/?fixture=review_prior");
  await contains("main", "USB-C cable");
  await click('[data-open="review"]');
  await contains("main", "AI suggestion");
  await press("Not sure");
  await contains("#screen-actions", "Undo");
  await press("Undo");
  await contains("main", "Keep");
  await press("Edit details");
  await evaluate(`(() => { const l = [...document.querySelectorAll("main label")].find(x => x.textContent === "Condition"); const i = document.getElementById(l.htmlFor); i.value = "Jacket intact"; i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await press("Save details");
  await contains("main", "Details changed. Choose a disposition");
  await contains("main", "Your identification");
  await contains("main", "Needs review");
  await press("Recycle");
  await contains("main", "Reviewed · Recycle");
  await press("Undo");
  await contains("main", "Needs review");

  for (const [width, height] of [[360, 800], [412, 915]]) {
    for (const theme of ["light", "dark"]) {
      viewport = { width, height, theme };
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true });
      await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme }] });
      if (process.env.CABLES_SCREENSHOTS === "failed" || (width === 360 && theme === "light")) {
        await navigate("/?fixture=identification_failed");
        await contains("main", "No agent finished the job.");
        await screenshot("items", "failed");
        await click("cables-sync-indicator button");
        await contains("#outbox", "Retry identification");
        await screenshot("uploads", "failed");
        await evaluate(`(async () => { (await import('/dev/browser-api.mjs')).api.retryIdentification = async () => { throw new Error('Conflict'); }; })()`);
        await press("Retry identification");
        await contains("#outbox", "Could not retry identification");
        await screenshot("uploads-rejected", "failed");
        await click("#back");
        await view("Items");
        await click('[data-open="review"]');
        await contains("main", "Identification failed");
        await screenshot("review", "failed");
        await press("Retry identification");
        await contains("#screen-actions", "Could not retry identification");
        await screenshot("review-rejected", "failed");
        await navigate("/?fixture=identification_failed");
        await contains("main", "No agent finished the job.");
        await click('[data-open="review"]');
        await contains("main", "Identification failed");
        await press("Retry identification");
        await contains("#screen-actions", "Identification queued.");
        await screenshot("review-queued", "failed");
        await navigate("/?fixture=identification_failed");
        await contains("main", "No agent finished the job.");
        await click("cables-sync-indicator button");
        await contains("#outbox", "Retry identification");
        await press("Retry identification");
        await contains("#upload-message", "Identification queued.");
        await screenshot("uploads-queued", "failed");
        if (process.env.CABLES_SCREENSHOTS === "failed") continue;
      }
      if (process.env.CABLES_SCREENSHOTS === "pairing" || (width === 360 && theme === "light")) {
        await navigate("/?fixture=all");
        await contains("main", "USB-C cable");
        await click('[data-open="settings"]');
        await click('[data-open="pair"]');
        await contains("main", "Phone paired");
        await click("#forget");
        await contains("main", "One-time code");
        await evaluate(`(() => {
          window.scanValue = '';
          window.BarcodeDetector = class { async detect() { return window.scanValue ? [{rawValue: window.scanValue}] : []; } };
          const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 240;
          canvas.getContext('2d').fillRect(0, 0, 320, 240);
          Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => canvas.captureStream(10) });
          HTMLMediaElement.prototype.play = async () => {};
          window.confirm = message => { window.pairConfirmation = message; return false; };
        })()`);
        await press("Scan QR");
        await contains("#pair-message", "Point the camera at a pairing QR code.");
        await screenshot("scanning", "pairing");
        await evaluate(`window.scanValue = 'not a pairing code'`);
        await contains("#pair-message", "This is not a pairing QR code");
        await screenshot("wrong-qr", "pairing");
        await evaluate(`window.scanValue = 'cables-pair://23456789AB?server=https%3A%2F%2Fexample.invalid'`);
        await until(() => evaluate(`window.pairConfirmation?.includes('https://example.invalid')`));
        assert.equal(await evaluate(`document.querySelector('#pair-code').value`), '23456789AB');
        assert.equal(await evaluate(`document.querySelector('#pair-url').value`), 'https://example.invalid');
        await contains("main", "One-time code");
        if (process.env.CABLES_SCREENSHOTS === "pairing") continue;
      }
      if (process.env.CABLES_SCREENSHOTS === "capture") {
        for (const scenario of ["empty", "mixed", "failure", "unpaired"]) {
          await navigate(`/?fixture=empty&capture_scenario=${scenario}`);
          await delay(300); await view("Items"); await click('[data-open="capture"]'); await view("Capture");
          if (scenario === "mixed" || scenario === "failure") {
            await evaluate(`(async () => { const blob = await (await fetch('/dev/cable.svg')).blob(); const input = document.querySelector('#pick'); const dt = new DataTransfer(); for (let i = 0; i < ${scenario === "mixed" ? 3 : 1}; i++) dt.items.add(new File([blob], 'sample' + i + '.svg', {type: 'image/svg+xml'})); input.files = dt.files; input.dispatchEvent(new Event('change', {bubbles:true})); })()`);
            await contains("#capture-message", scenario === "mixed" ? "3 photos" : "Outbox storage is full");
          }
          if (scenario === "unpaired") await contains("#capture-upload-message", "wait for pairing");
          await screenshot(scenario, "capture");
        }
      }
      for (const fixture of ["review_dark", "review_laptop"]) {
        await navigate(`/?fixture=${fixture}`);
        await contains("main", "Unknown item");
        await click('[data-open="review"]');
        await contains("main", "Needs your check");
        await screenshot(fixture, "review");
      }
      await navigate("/?fixture=all");
      await view("Items");
      await contains("main", "USB-C cable");
      await click('[data-open="settings"]');
      await view("Settings");
      await click('[data-open="pair"]');
      await contains("main", "Phone paired");
      await screenshot("paired", "pairing");
      await click("#forget");
      await contains("main", "One-time code");
      await screenshot("unpaired", "pairing");
      await evaluate(`document.querySelector("#pair-url").value = "https://example.invalid"; document.querySelector("#pair-code").value = "error"; document.querySelector("form").requestSubmit()`);
      await contains("#pair-message", "Could not pair this phone");
      await screenshot("error", "pairing");
      await navigate("/?fixture=all");
      await view("Items");
      await contains("main", "USB-C cable");
      const tour = async (routes) => {
        for (const [name, title, children = []] of routes) {
          await click(`main [data-open="${name}"], header [data-open="${name}"], nav [data-open="${name}"]`);
          await view(title);
          if (name === "review") await contains("main", "AI suggestion");
          await screenshot(name);
          if (name === "review") {
            await screenshot("review", "review");
            await press("View photo");
            await screenshot("photo", "review");
            await press("Back to review");
            await press("Edit details");
            await screenshot("edit", "review");
            await press("Cancel");
          }
          if (name === "uploads") await screenshot("uploads", "outbox");
          await tour(children);
          const parent = await evaluate(`location.hash`);
          await click("#back");
          await until(() => evaluate(`location.hash !== ${JSON.stringify(parent)}`));
        }
      };
      await screenshot("items");
      await tour([
        ["capture", "Capture"],
        ["uploads", "Uploads and identification"],
        ["settings", "Settings", [["pair", "Pair this phone"]]],
        ["review", "Review item"],
        ["item", "Item details"],
      ]);
      await click('[data-tab="boxes"]');
      await view("Boxes");
      await screenshot("boxes");
      await tour([
        ["create-box", "Create box"],
        ["scan", "Scan box QR"],
        ["box", "Box details", [
          ["label", "Box QR label"],
          ["add-items", "Add items"],
          ["move-item", "Move to box"],
        ]],
      ]);
      await back("Items");
      await navigate("/?fixture=offline");
      await contains("cables-sync-indicator", "Offline");
      await click("cables-sync-indicator button");
      await contains("#offline-note", "Identification updates are paused");
      await screenshot("uploads-offline", "outbox");
    }
  }

  const nativeServer = createDevServer({ useMockAdapter: false }).listen(0, "127.0.0.1");
  await once(nativeServer, "listening");
  t.after(() => nativeServer.close());
  const nativeOrigin = `http://127.0.0.1:${nativeServer.address().port}`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.__TAURI__ = { core: { async invoke(command) {
      if (command === "app_info") return { data_dir: "sample://cables", outbox_count: 2 };
      if (command === "list_outbox") {
        const photo = { content_type: "image/svg+xml", size: 0, sha256: "0".repeat(64), last_error: null };
        return [
          { ...photo, id: "queued-sample", name: "queued.svg", created_at: 1795770000,
            state: "queued", attempts: 0, server_id: null },
          { ...photo, id: "uploaded-sample", name: "uploaded.svg", created_at: 1795770001,
            state: "uploaded", attempts: 1, server_id: "server-sample" }
        ];
      }
      throw new Error("Unexpected native command: " + command);
    } } };
  ` });

  for (const [width, height] of [[360, 800], [412, 915]]) {
    for (const theme of ["light", "dark"]) {
      viewport = { width, height, theme };
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true });
      await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme }] });
      await navigate("/", nativeOrigin);
      await contains("main", "Waiting to upload");
      await contains("main", "Uploaded");
      const ids = await evaluate('Array.from(document.querySelectorAll("main [data-id]"), (row) => row.dataset.id)');
      assert.deepEqual(ids, ["uploaded-sample", "queued-sample"]);
      await contains("cables-sync-indicator", "1 upload pending");
      await screenshot("local-items", "adapter");
      await click('[data-tab="boxes"]');
      await contains("main", "Box inventory unavailable");
    }
  }
  assert.deepEqual(exceptions, []);
});
