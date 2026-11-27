// Spike UI: vanilla JS, no bundler. Talks to the Rust core through window.__TAURI__.
const { invoke } = window.__TAURI__.core;

const $ = (id) => document.getElementById(id);
const logEl = $("log");

function log(msg) {
  const line = `${new Date().toISOString().slice(11, 19)} ${msg}`;
  logEl.textContent = `${line}\n${logEl.textContent}`.slice(0, 6000);
}

// Settings survive restarts in localStorage. Spike only: the real app keeps the device token in secure storage.
$("url").value = localStorage.getItem("url") || "";
$("token").value = localStorage.getItem("token") || "";
$("url").addEventListener("change", () => localStorage.setItem("url", $("url").value.trim()));
$("token").addEventListener("change", () => localStorage.setItem("token", $("token").value));

async function render() {
  const items = await invoke("list_outbox");
  $("outbox").innerHTML = "";
  for (const it of items) {
    const li = document.createElement("li");
    const state = it.state;
    const kb = Math.round(it.size / 1024);
    li.innerHTML =
      `<span class="state ${state}">${state}</span> ${it.id.slice(0, 8)} · ${kb} KB · tries ${it.attempts}` +
      (it.server_id ? ` · server ${String(it.server_id).slice(0, 8)}` : "") +
      (it.last_error ? `<br>${it.last_error}` : "");
    $("outbox").appendChild(li);
  }
}

async function saveFile(file, source) {
  if (!file) return;
  log(`${source}: got ${file.name || "(no name)"} type=${file.type} size=${file.size}`);
  // On Android Tauri cannot send raw bodies, so the photo travels as base64 text in JSON.
  const t0 = performance.now();
  const dataBase64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.readAsDataURL(file);
  });
  const item = await invoke("save_photo", {
    name: file.name || "photo",
    contentType: file.type || "application/octet-stream",
    dataBase64,
  });
  log(`${source}: saved to outbox as ${item.id.slice(0, 8)} in ${Math.round(performance.now() - t0)} ms`);
  await render();
}

$("cam").addEventListener("change", (e) => saveFile(e.target.files[0], "capture").catch((err) => log(`capture error: ${err}`)));
$("pick").addEventListener("change", (e) => saveFile(e.target.files[0], "gallery").catch((err) => log(`gallery error: ${err}`)));

// Stress test for the IPC path: an 8 MB synthetic file, the size of a large photo.
$("big").addEventListener("click", async () => {
  try {
    const mb = 8;
    const data = new Uint8Array(mb * 1024 * 1024);
    for (let i = 0; i < data.length; i += 65536) crypto.getRandomValues(data.subarray(i, i + 65536));
    await saveFile(new File([data], "synthetic-8mb.bin", { type: "application/octet-stream" }), "synthetic");
  } catch (err) {
    log(`synthetic error: ${err}`);
  }
});

$("gum").addEventListener("click", async () => {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    log("getUserMedia: not available in this WebView");
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    const track = stream.getVideoTracks()[0];
    log(`getUserMedia: OK, track=${track ? track.label : "none"}`);
    stream.getTracks().forEach((t) => t.stop());
  } catch (err) {
    log(`getUserMedia: ${err.name}: ${err.message}`);
  }
});

$("flush").addEventListener("click", async () => {
  const url = $("url").value.trim();
  const token = $("token").value;
  if (!url) { log("set the server URL first"); return; }
  try {
    const report = await invoke("flush_outbox", { baseUrl: url, token });
    log(`flush: uploaded=${report.uploaded} failed=${report.failed} remaining=${report.remaining}`);
  } catch (err) {
    log(`flush error: ${err}`);
  }
  await render();
});

$("refresh").addEventListener("click", render);

(async () => {
  try {
    const info = await invoke("app_info");
    log(`data dir: ${info.data_dir}`);
    log(`user agent: ${navigator.userAgent}`);
  } catch (err) {
    log(`app_info error: ${err}`);
  }
  await render();
})();
