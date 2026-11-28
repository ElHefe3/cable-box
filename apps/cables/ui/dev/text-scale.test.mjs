import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { openBrowser } from "./browser-harness.mjs";

// Android lets people scale text to about 200 percent. Nothing may overflow sideways, the header,
// primary actions and tab bar must stay on screen, and every button must stay at least 48 px.
const screens = [
  { name: "items", open: async () => {} },
  { name: "review", open: async (b) => { await b.click('[data-open="review"]'); await b.view("Review cable"); } },
  { name: "capture", open: async (b) => { await b.click('[data-open="capture"]'); await b.view("Capture"); } },
];

async function measure(b) {
  return b.evaluate(`(() => {
    const vw = innerWidth, vh = innerHeight;
    const rect = (el) => el.getBoundingClientRect();
    const visible = (el) => { const r = rect(el); return r.width > 0 && r.height > 0; };
    const buttons = Array.from(document.querySelectorAll("button")).filter(visible);
    const dock = document.querySelector(".dock");
    const header = document.querySelector("header") || document.querySelector(".app-title");
    return {
      pageOverflow: document.documentElement.scrollWidth - vw,
      mainOverflow: (document.querySelector("main")?.scrollWidth ?? 0) - vw,
      buttonsOffscreenX: buttons.filter((el) => rect(el).left < -1 || rect(el).right > vw + 1).map((el) => el.textContent.trim().slice(0, 30)),
      smallTargets: buttons.filter((el) => Math.min(rect(el).width, rect(el).height) < 48).map((el) => el.textContent.trim().slice(0, 30)),
      dockVisible: dock ? !dock.hidden && rect(dock).bottom <= vh + 1 && rect(dock).top >= 0 : null,
      dockHeightRatio: dock ? rect(dock).height / vh : null,
      mainVisibleRatio: (() => { const m = document.querySelector("main"); if (!m) return 1; const r = rect(m); return Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)) / vh; })(),
      stackedLetters: Array.from(document.querySelectorAll(".dock nav button")).filter(visible).filter((el) => rect(el).height > 96).map((el) => el.textContent.trim()),
      headerVisible: header ? rect(header).top >= -1 && rect(header).bottom > 0 : null,
      clippedText: Array.from(document.querySelectorAll("button, h1, .cables-row")).filter(visible)
        .filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible")
        .map((el) => el.textContent.trim().slice(0, 30)),
    };
  })()`);
}

for (const { name, open } of screens) {
  test(`${name} holds up at 200 percent text`, async (t) => {
    const b = await openBrowser(t);
    await b.navigate("/?fixture=all");
    await b.contains("main", "USB-C cable");
    await open(b);
    await b.evaluate(`document.documentElement.style.fontSize = "200%"`);
    await b.evaluate("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))");
    const cramped = await b.evaluate(`document.querySelector(".app").classList.contains("cramped")`);
    const m = await measure(b);
    if (cramped) {
      await b.evaluate(`document.querySelector(".dock").scrollIntoView({ block: "end" })`);
      await b.evaluate("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))");
    }
    const reachable = await measure(b);
    assert.ok(m.pageOverflow <= 1, `${name}: page scrolls sideways by ${m.pageOverflow}px`);
    assert.ok(m.mainOverflow <= 1, `${name}: content wider than the screen by ${m.mainOverflow}px`);
    assert.deepEqual(m.buttonsOffscreenX, [], `${name}: buttons off screen`);
    assert.deepEqual(m.smallTargets, [], `${name}: touch targets under 48px`);
    assert.deepEqual(m.clippedText, [], `${name}: clipped text`);
    assert.notEqual(reachable.dockVisible, false, `${name}: tab bar cannot be brought fully on screen`);
    assert.deepEqual(m.stackedLetters, [], `${name}: dock buttons wrap letter by letter`);
    assert.ok(cramped || m.dockHeightRatio <= 0.37, `${name}: the dock fills ${Math.round(m.dockHeightRatio * 100)}% of the screen`);
    assert.ok(m.mainVisibleRatio >= 0.2, `${name}: only ${Math.round(m.mainVisibleRatio * 100)}% of the screen shows content`);
    assert.notEqual(m.headerVisible, false, `${name}: header off screen`);
    if (process.env.CABLES_SCREENSHOTS === "1" || process.env.CABLES_SCREENSHOTS === "states") {
      const folder = fileURLToPath(new URL("../../../../docs/design/screens/states/", import.meta.url));
      await mkdir(folder, { recursive: true });
      const { data } = await b.send("Page.captureScreenshot", { format: "png" });
      await writeFile(resolve(folder, `text200-${name}-360x800.png`), Buffer.from(data, "base64"));
    }
  });
}
