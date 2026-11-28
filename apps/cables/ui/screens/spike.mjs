import { statusChip } from "../components/status.mjs";
import { itemDisplayStatus, itemFromOutbox } from "../api.mjs";

export function captureTools(api, refresh, connection, log) {
  let saving = false;
  let uploading = false;
  let photoMessage = "";
  let uploadMessage = "";
  let selectedPhoto;
  let paint = () => {};

  async function save() {
    if (!selectedPhoto || saving) return;
    saving = true;
    photoMessage = "Saving photo…";
    paint();
    try {
      const item = await api.savePhoto(selectedPhoto);
      selectedPhoto = undefined;
      photoMessage = "Saved on this phone";
      log(`Saved to outbox as ${item.id.slice(0, 8)}`);
      await refresh();
    } catch (error) {
      photoMessage = "Couldn’t save photo";
      log(`Save error: ${error}`);
    } finally {
      saving = false;
      paint();
    }
  }

  async function flush() {
    if (uploading) return;
    uploading = true; uploadMessage = "Uploading photos..."; paint();
    try {
      const report = await api.flushOutbox();
      uploadMessage = `${report.uploaded} uploaded - ${report.failed} failed - ${report.remaining} pending`;
    } catch (error) { uploadMessage = `Could not upload photos: ${error.message ?? error}`; }
    finally { await refresh(); uploading = false; paint(); }
  }

  return {
    mount(name, main, actions, model) {
      paint = () => {};
      if (name === "capture") {
        main.innerHTML = `
          <section class="cables-card">
            <p class="cables-copy">Fit both cable ends in the frame.</p>
            <button type="button" class="cables-button" data-pick="pick" data-focus="gallery">Pick from gallery</button>
            <input id="cam" type="file" class="file-picker" tabindex="-1" aria-hidden="true" accept="image/*" capture="environment">
            <input id="pick" type="file" class="file-picker" tabindex="-1" aria-hidden="true" accept="image/*">
          </section>
          <p id="capture-message" role="status"></p>
          <button type="button" class="cables-button" id="retry-save" data-focus="retry-save" hidden>Retry save</button>`;
        if (model.captureIllustration) {
          const image = document.createElement("img");
          image.className = "photo";
          image.src = model.captureIllustration;
          image.alt = "Illustrated cable placeholder";
          main.querySelector("section").prepend(image);
        }
        actions.innerHTML = `<button type="button" class="cables-button cables-button--primary" data-pick="cam" data-focus="shutter">Take photo</button>`;
        const inputs = main.querySelectorAll("input");
        const buttons = [...main.querySelectorAll("[data-pick]"), ...actions.children];
        for (const button of buttons) {
          button.onclick = () => main.querySelector(`#${button.dataset.pick}`).click();
        }
        for (const input of inputs) {
          input.onchange = () => {
            const [file] = input.files;
            input.value = "";
            if (!file || saving) return;
            selectedPhoto = file;
            void save();
          };
        }
        const message = main.querySelector("#capture-message");
        const retry = main.querySelector("#retry-save");
        retry.onclick = save;
        paint = () => {
          message.textContent = photoMessage;
          retry.hidden = !selectedPhoto || saving;
          for (const button of buttons) button.disabled = saving;
        };
      } else if (name === "uploads") {
        main.innerHTML = `
          <section class="stack">
            <div class="cables-flow">
              <button type="button" class="cables-button cables-button--primary" id="flush" data-focus="upload">Upload now</button>
              <button type="button" class="cables-button" id="refresh" data-focus="refresh">Refresh</button>
            </div>
            <p class="cables-copy" id="upload-message" role="status" hidden></p>
            <p class="cables-muted" id="last-updated"></p>
            <p class="cables-muted" id="offline-note" hidden>Offline. Photos stay on this phone. Identification updates are paused until you reconnect.</p>
            <p class="cables-copy" id="outbox-empty"></p>
            <ul class="rows" id="outbox"></ul>
          </section>`;
        const flushButton = main.querySelector("#flush");
        const list = main.querySelector("#outbox");
        const empty = main.querySelector("#outbox-empty");
        const message = main.querySelector("#upload-message");
        const offlineNote = main.querySelector("#offline-note");
        flushButton.onclick = flush;
        main.querySelector("#refresh").onclick = refresh;
        paint = () => {
          main.querySelector("#last-updated").textContent = model.lastUpdated ? `Last updated ${model.lastUpdated.toLocaleTimeString()}` : "Not updated yet";
          flushButton.disabled = uploading || !model.paired;
          if (!model.paired) { message.hidden = false; message.textContent = "Uploads wait for pairing. Open Settings to pair this phone."; }
          flushButton.textContent = model.outbox?.some(({ state }) => state === "failed") ? "Retry upload" : "Upload now";
          if (model.paired) { message.hidden = !uploadMessage; message.textContent = uploadMessage; }
          empty.hidden = !model.outboxError && Boolean(model.outbox?.length);
          empty.textContent = model.outboxError
            ? "Couldn’t load the outbox. Choose Refresh to try again."
            : model.outbox ? "No photos in the outbox." : "Loading outbox…";
          offlineNote.hidden = navigator.onLine && !model.offline;
          const records = model.outbox ?? [];
          const byId = new Map();
          for (const record of records) {
            byId.set(record.id, record);
            if (record.server_id) byId.set(record.server_id, record);
          }
          const items = [...(model.items ?? [])];
          const ids = new Set(items.map((item) => item.id));
          for (const record of records) if (!ids.has(record.id) && !ids.has(record.server_id)) items.push(itemFromOutbox(record));
          empty.hidden = !model.outboxError && Boolean(items.length);
          list.replaceChildren(...items.map((item) => {
            const record = byId.get(item.id);
            const row = document.createElement("li");
            row.className = "cables-card upload-row";
            const title = document.createElement("strong");
            title.textContent = item.name || "Unknown cable";
            const details = document.createElement("p");
            details.className = "cables-muted";
            const size = Math.round((record?.size ?? 0) / 1024);
            const attempts = record?.attempts === 1 ? "1 attempt" : `${record?.attempts ?? 0} attempts`;
            const server = record?.server_id ? ` - Server ID ${String(record.server_id).slice(0, 8)}` : "";
            details.textContent = `${size} KB - ${attempts}${server}`;
            const image = item.photos?.[0]?.url && document.createElement("img");
            if (image) { image.src = item.photos[0].url; image.alt = ""; image.className = "thumb"; row.append(image); }
            const body = document.createElement("div");
            body.className = "upload-row__body";
            body.append(title, statusChip(itemDisplayStatus(item, record)));
            if (record) body.append(details);
            row.append(body);
            if (record?.last_error) {
              const error = document.createElement("p");
              error.className = "cables-field__error";
              error.textContent = record.last_error;
              body.append(error);
            }
            return row;
          }));
        };
      } else if (name === "settings") {
        main.innerHTML = `<section class="cables-card stack"><h2 class="cables-title">Device pairing</h2><p class="cables-copy">Connect this phone to your server.</p><button type="button" class="cables-button" data-open="pair" data-focus="pair">Server pairing</button></section>`;
      } else if (name === "pair") {
        const renderPair = () => {
          if (model.paired) {
            main.innerHTML = `<section class="cables-card stack"><h2 class="cables-title">Phone paired</h2><p class="cables-copy">Connected server</p><p id="paired-address" class="cables-copy"></p><button type="button" class="cables-button" id="forget">Forget this server</button></section>`;
            main.querySelector("#paired-address").textContent = model.baseUrl;
            main.querySelector("#forget").onclick = async () => {
              if (!confirm("Forget this server? You will need a new pairing code to connect again.")) return;
              try { await api.unpair(); model.paired = false; model.baseUrl = null; connection("unpaired"); renderPair(); await refresh(); }
              catch (error) { main.querySelector("#paired-address").textContent = `Could not forget server: ${error.message ?? error}`; }
            };
          } else {
            main.innerHTML = `<form class="cables-card stack"><p class="cables-copy">Enter your server address and one-time pairing code.</p><div class="cables-field"><label for="pair-url">Server URL</label><input id="pair-url" type="url" inputmode="url" autocapitalize="off" autocomplete="url" placeholder="https://example.invalid" required></div><div class="cables-field"><label for="pair-code">One-time code</label><input id="pair-code" type="text" autocapitalize="characters" autocomplete="off" required></div><p class="cables-field__error" role="status" id="pair-message"></p><button class="cables-button cables-button--primary" type="submit">Pair</button></form>`;
            const form = main.querySelector("form"), button = form.querySelector("button"), message = form.querySelector("#pair-message");
            form.onsubmit = async event => {
              event.preventDefault(); button.disabled = true; button.textContent = "Pairing..."; message.textContent = "Connecting to server...";
              try {
                const status = await api.pair(form.querySelector("#pair-url").value, form.querySelector("#pair-code").value, "Cables phone");
                model.paired = status.paired; model.baseUrl = status.base_url; connection("connected"); renderPair(); await refresh();
              } catch (error) { message.textContent = error.message ?? String(error); button.disabled = false; button.textContent = "Pair"; }
            };
          }
        };
        renderPair();
      } else {
        return false;
      }
      paint();
      return true;
    },
    update() {
      paint();
    },
  };
}
