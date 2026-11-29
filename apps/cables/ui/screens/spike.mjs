import { createCaptureSession } from "./capture.mjs";
import { itemTitle } from "../fields.mjs";
import { statusChip } from "../components/status.mjs";
import { itemDisplayStatus, itemFromOutbox } from "../api.mjs";
import { createScanner } from '../scanner.mjs';
import { parsePairPayload } from '../pair-code.mjs';

export function captureTools(api, refresh, connection, log) {
  let uploading = false;
  let uploadMessage = "";
  let paint = () => {};
  let activeModel;
  let pairScanner;
  const session = createCaptureSession(api, {
    refresh, canUpload: () => activeModel?.paired && navigator.onLine && !activeModel.offline,
    changed: () => paint(),
  });

  async function flush() {
    if (uploading) return;
    uploading = true; uploadMessage = "Uploading photos..."; paint();
    try {
      const report = await api.flushOutbox();
      uploadMessage = `${report.uploaded} uploaded - ${report.failed} failed - ${report.remaining} pending`;
    } catch (error) { uploadMessage = "Could not upload photos. Check your connection and try again."; }
    finally { await refresh(); uploading = false; paint(); }
  }

  return {
    mount(name, main, actions, model) {
      pairScanner?.stop(); pairScanner = undefined;
      paint = () => {};
      if (name !== "capture") model.captureAuto = false;
      if (name === "capture") {
        activeModel = model;
        main.innerHTML = `
          <section class="stack capture-screen">
            <p class="cables-copy">Fit both cable ends in the frame. The camera needs permission to take a photo of your cable.</p>
            <button type="button" class="cables-button" data-pick="pick" data-focus="gallery">Pick from gallery</button>
            <input id="cam" type="file" class="file-picker" tabindex="-1" aria-hidden="true" accept="image/*" capture="environment">
            <input id="pick" type="file" class="file-picker" tabindex="-1" aria-hidden="true" accept="image/*" multiple>
            <p id="capture-message" role="status"></p>
            <button type="button" class="cables-button" id="retry-save" data-focus="retry-save" hidden>Retry save</button>
            <section aria-labelledby="session-title"><h2 class="cables-title" id="session-title">This session</h2><p id="session-count" class="cables-muted"></p><ul class="capture-strip" id="capture-strip"></ul></section>
            <p id="capture-upload-message" role="status"></p>
            <button type="button" class="cables-button" id="capture-upload">Upload now</button>
            <button type="button" class="cables-button" data-open="pair" id="capture-pair">Pair this phone</button>
          </section>`;
        actions.innerHTML = `<button type="button" class="cables-button cables-button--primary" data-pick="cam" data-focus="shutter">Take photo</button>`;
        const buttons = [...main.querySelectorAll("[data-pick]"), ...actions.children];
        for (const button of buttons) button.onclick = () => {
          try { main.querySelector(`#${button.dataset.pick}`).click(); }
          catch { session.message = "Camera or gallery unavailable. Try picking from gallery."; paint(); }
        };
        for (const input of main.querySelectorAll("input")) {
          input.onchange = () => { const files = [...input.files]; input.value = ""; void session.select(files); };
          input.oncancel = () => { void session.select([]); };
        }
        // Opening Capture goes straight to the camera, like the phone's own camera button: the tap that opened
        // this screen is the gesture that allows it. Coming back from the camera does not open it again.
        if (!model.captureAuto) { model.captureAuto = true; try { main.querySelector("#cam").click(); } catch { /* the Take photo button still works */ } }
        main.querySelector("#retry-save").onclick = () => void session.retry();
        main.querySelector("#capture-upload").onclick = () => void session.upload();
        paint = () => {
          main.querySelector("#capture-message").textContent = session.message;
          main.querySelector("#retry-save").hidden = !session.retryFiles.length || session.saving;
          for (const button of buttons) button.disabled = session.saving;
          main.querySelector("#session-count").textContent = `${session.photos.length} ${session.photos.length === 1 ? "photo" : "photos"} saved`;
          const list = main.querySelector("#capture-strip");
          list.replaceChildren(...session.photos.map(photo => {
            const record = model.outbox?.find(entry => entry.id === photo.id) ?? photo.record;
            const row = document.createElement("li"); row.className = "capture-photo";
            const image = document.createElement("img"); image.src = photo.url; image.alt = "Saved photo";
            const label = document.createElement("span");
            label.textContent = session.uploading && record.state !== "uploaded" ? "Uploading" : ({ queued: "Waiting to upload", uploading: "Uploading", uploaded: "Uploaded", failed: "Upload failed" }[record.state] ?? "Waiting to upload");
            row.append(image, label);
            if (record.state === "failed" && record.last_error) { const reason = document.createElement("span"); reason.className = "cables-field__error"; reason.textContent = "Upload failed. Check your connection and retry upload."; row.append(reason); }
            return row;
          }));
          const note = main.querySelector("#capture-upload-message");
          note.textContent = !model.paired ? "Uploads wait for pairing." : !navigator.onLine || model.offline ? "Offline. Photos stay on this phone until you reconnect." : session.uploadMessage;
          main.querySelector("#capture-pair").hidden = model.paired;
          main.querySelector("#capture-upload").disabled = !model.paired || !navigator.onLine || model.offline || session.uploading;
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
            ? "Couldnâ€™t load the outbox. Choose Refresh to try again."
            : model.outbox ? "No photos in the outbox." : "Loading outboxâ€¦";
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
            title.textContent = itemTitle(item);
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
            if (item.status === 'identification_failed') {
              const explanation = document.createElement('p'); explanation.className = 'cables-copy';
              explanation.textContent = `${item.job_error || 'The identification job did not finish.'} Retry identification or sort the cable manually.`;
              const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'cables-button'; retry.textContent = 'Retry identification';
              const result = document.createElement('p'); result.setAttribute('role', 'status');
              retry.onclick = async () => { retry.disabled = true; result.textContent = 'Retrying identification…'; try { await api.retryIdentification(item.id); await refresh(); uploadMessage = 'Identification queued.'; paint(); } catch { result.textContent = 'Could not retry identification. Check your connection or refresh and try again.'; retry.disabled = false; } };
              body.append(explanation, retry, result);
            }
            if (record) body.append(details);
            row.append(body);
            if (record?.last_error) {
              const error = document.createElement("p");
              error.className = "cables-field__error";
              error.textContent = "Upload failed. Check your connection and retry upload.";
              body.append(error);
            }
            return row;
          }));
        };
      } else if (name === "settings") {
        main.innerHTML = `<section class="cables-card stack"><h2 class="cables-title">Device pairing</h2><p class="cables-copy">Connect this phone to your server.</p><button type="button" class="cables-button" data-open="pair" data-focus="pair">Server pairing</button></section>`;
        // Identification: the server can nudge the agent. Shown only when the server has a webhook.
        const section = document.createElement("section"); section.className = "cables-card stack";
        section.innerHTML = `<h2 class="cables-title">Identification</h2><p class="cables-copy" id="auto-copy">Checking the server…</p>`;
        main.append(section);
        const showWebhook = (webhook) => {
          const copy = section.querySelector("#auto-copy");
          if (!webhook?.configured) { copy.textContent = "This server has no identification webhook. Items are identified when your agent next checks the queue."; return; }
          copy.textContent = "New photos can start the agent by themselves. Turn this off to start it per item with Identify now.";
          const row = document.createElement("label"); row.className = "cables-check";
          const box = document.createElement("input"); box.type = "checkbox"; box.id = "auto-identify"; box.checked = webhook.auto; box.disabled = !model.paired;
          const text = document.createElement("span"); text.textContent = "Identify new photos automatically";
          const status = document.createElement("p"); status.setAttribute("role", "status"); status.className = "cables-muted";
          box.onchange = async () => {
            box.disabled = true; status.textContent = "";
            try { const out = await api.setAutoIdentify(box.checked); box.checked = out.auto_identify; model.webhook = { ...model.webhook, auto: out.auto_identify }; }
            catch { box.checked = !box.checked; status.textContent = "Could not change this. Check your connection and try again."; }
            box.disabled = false;
          };
          row.append(box, text); section.append(row, status);
        };
        api.getIdentifyWebhook().then(showWebhook, () => { section.querySelector("#auto-copy").textContent = "Connect to the server to change this."; });
      } else if (name === "pair") {
        const renderPair = () => {
          if (model.paired) {
            main.innerHTML = `<section class="cables-card stack"><h2 class="cables-title">Phone paired</h2><p class="cables-copy">Connected server</p><p id="paired-address" class="cables-copy"></p><button type="button" class="cables-button" id="forget">Forget this server</button></section>`;
            main.querySelector("#paired-address").textContent = model.baseUrl;
            main.querySelector("#forget").onclick = async () => {
              if (!confirm("Forget this server? You will need a new pairing code to connect again.")) return;
              try { await api.unpair(); model.paired = false; model.baseUrl = null; connection("unpaired"); renderPair(); await refresh(); }
              catch (error) { main.querySelector("#paired-address").textContent = "Could not forget the server. Try again."; }
            };
          } else {
            main.innerHTML = `<form class="cables-card stack"><p class="cables-copy">Enter your server address and one-time pairing code.</p><div class="cables-field"><label for="pair-url">Server URL</label><input id="pair-url" type="url" inputmode="url" autocapitalize="off" autocomplete="url" placeholder="https://example.invalid" required></div><div class="cables-field"><label for="pair-code">One-time code</label><input id="pair-code" type="text" autocapitalize="characters" autocomplete="off" required></div><p class="cables-field__error" role="status" id="pair-message"></p><button class="cables-button cables-button--primary" type="submit">Pair</button></form>`;
            const form = main.querySelector("form"), button = form.querySelector("button"), message = form.querySelector("#pair-message");
            const scan = document.createElement('button'); scan.type = 'button'; scan.className = 'cables-button'; scan.textContent = 'Scan QR'; form.insertBefore(scan, message);
            scan.onclick = () => {
              scan.disabled = true;
              const video = document.createElement('video'); video.className = 'scanner-video'; video.autoplay = true; video.muted = true; video.playsInline = true; form.insertBefore(video, message);
              pairScanner = createScanner({ getUserMedia: navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices), Detector: window.BarcodeDetector, parser: parsePairPayload, target: 'pairing', invalidMessage: 'This is not a pairing QR code. Scan the pairing code from your server.', onMessage: text => { message.textContent = text; }, onCode: data => {
                pairScanner.stop(); video.remove(); scan.disabled = false;
                form.querySelector('#pair-url').value = data.server; form.querySelector('#pair-code').value = data.code;
                if (confirm(`Pair with ${data.server}?`)) form.requestSubmit();
              } });
              void pairScanner.start(video);
            };
            form.onsubmit = async event => {
              event.preventDefault(); button.disabled = true; button.textContent = "Pairing..."; message.textContent = "Connecting to server...";
              try {
                const status = await api.pair(form.querySelector("#pair-url").value, form.querySelector("#pair-code").value, "Cables phone");
                model.paired = status.paired; model.baseUrl = status.base_url; connection("connected"); renderPair(); await refresh();
              } catch (error) { message.textContent = "Could not pair this phone. Check the address and code, then try again."; button.disabled = false; button.textContent = "Pair"; }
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
