import "./components/status.mjs";
import { itemFromOutbox, NotImplementedError } from "./api.mjs";
import { filterItems } from "./screens/items.mjs";
import { startNavigation } from "./navigation.mjs";
import { inventoryScreen, overlayScreens, screenTitles, PAGE_SIZE } from "./screens/inventory.mjs";
import { mountLoaders } from "./loading.mjs";
import { createReview } from "./screens/review.mjs";
import { mountReview } from "./screens/review-view.mjs";
import { createBoxes, mountBoxes } from "./screens/boxes.mjs";
import { mountLabel, mountScanner } from './screens/label-scan.mjs';
import { labelSvg } from './label.mjs';
import { captureTools } from "./screens/spike.mjs";
import { createRefreshSchedule } from "./refresh.mjs";
import { createFieldsEditor, itemTitle } from "./fields.mjs";
import { icon } from "./components/icons.mjs";
import { togglePhotoMenu } from "./components/photo-menu.mjs";
import { createPhotoVisit } from './screens/photos.mjs';
import { reviewSignature } from './review-signature.mjs';

const main = document.querySelector("main");
const heading = document.querySelector("#title");
const back = document.querySelector("#back");
const settings = document.querySelector('[data-open="settings"]');
// Back and Settings are round icon buttons that line up with the title.
for (const [element, name, label] of [[document.querySelector("#back"), "back", "Back"], [settings, "settings", "Settings"]]) {
  if (!element) continue;
  element.replaceChildren(icon(name)); element.setAttribute("aria-label", label); element.title = label; element.classList.add("icon-button");
}
// Capture is a camera icon in the middle of the navigation island; the label stays for screen readers.
{
  const capture = document.querySelector('nav [data-capture-menu]');
  if (capture) { capture.replaceChildren(icon("camera")); capture.setAttribute("aria-label", "Capture"); capture.title = "Capture"; capture.classList.add("nav-camera"); }
}
const sync = document.querySelector("cables-sync-indicator");
const tabs = document.querySelector("nav");
const actions = document.querySelector("#screen-actions");
const dock = document.querySelector(".dock");
export function start(api, { offline = false, mockConnected = false, captureIllustration } = {}) {
  if (!api) {
    main.textContent = "Open Cables in the app or through the desktop harness.";
    sync.hidden = settings.hidden = dock.hidden = true;
    return;
  }
  const model = {
    connection: "checking",
    log: "",
    captureIllustration,
    offline,
    filters: {}, filtersOpen: false, searches: { items: "", boxes: "" }, visible: PAGE_SIZE,
    selecting: false, selected: new Set(), notice: "",
  };
  const connected = () => navigator.onLine && !offline && model.connection === "connected";
  const boxesService = createBoxes(api, connected);
  let scanVisit;
  let current;
  let showingTools;
  let latestRefresh = 0;
  let reviewVisit;
  let manualVisit;
  let photoVisit;
  let searchTimer, searchSequence = 0;
  async function search() {
    const name = current?.name; if (!["items", "boxes"].includes(name)) return;
    const sequence = ++searchSequence, q = model.searches[name].trim();
    try {
      if (!connected()) throw new Error("offline");
      // Filters are applied here, never by the server: statuses such as Waiting and Uploading are worked out on the phone, and an older server does not know "none" or "decided".
      // Without a search the list on the phone is already complete, so the server is only asked when there is text to search for.
      if (name === "items" && !q) { if (sequence !== searchSequence) return; model.itemResults = null; model.searchOffline = false; if (current?.name === name) updateInventory(); return; }
      const fetched = name === "items" ? await api.listItems({ q, limit: 500 }) : await api.listBoxes({ q });
      const found = name === "items" ? filterItems(fetched, model.outbox, model.filters) : fetched;
      const hidden = pendingIds(), result = name === "items" && hidden.size ? found.filter(entry => !hidden.has(entry.id)) : found;
      if (sequence !== searchSequence) return;
      if (name === "items") { const known = new Set((model.items || []).map(item => item.id)); model.items = [...(model.items || []), ...result.filter(item => !known.has(item.id))]; }
      model[name === "items" ? "itemResults" : "boxResults"] = result; model.searchOffline = false;
    } catch {
      if (sequence !== searchSequence) return;
      model[name === "items" ? "itemResults" : "boxResults"] = null; model.searchOffline = true;
    }
    if (current?.name === name) updateInventory();
  }
  function photosFor(frame, item) {
    if (!photoVisit || photoVisit.key !== frame.key) {
      const visit = { key: frame.key };
      visit.photos = createPhotoVisit(api, item, updated => {
        const index = model.items.findIndex(entry => entry.id === updated.id);
        const before = index >= 0 ? model.items[index].job_status : undefined;
        if (index >= 0) model.items[index] = updated;
        // A new photo can put the identification back in the queue: reload so the screen shows it.
        if (before !== updated.job_status) void refresh();
      });
      photoVisit = visit; void visit.photos.load();
    }
    return photoVisit.photos;
  }
  const schedule = createRefreshSchedule(refresh);
  if (document.hidden) schedule.visibility(false);
  let refreshTail = Promise.resolve();

  function updateSync() {
    const pending = model.outbox?.filter(({ state }) => state !== "uploaded").length ?? 0;
    const connection = navigator.onLine && !offline ? model.connection : "offline";
    sync.update(connection, pending, current?.name === "uploads");
  }

  function connection(status) {
    model.connection = status;
    updateSync();
    if (showingTools) tools.update();
    else if (current?.name === "boxes") updateInventory();
  }

  function log(message) {
    const time = new Date().toISOString().slice(11, 19);
    model.log = `${model.log}${time} ${message}\n`.slice(-6000);
    tools.update();
  }


  // ---- Photos and paging for the Items list ----
  // Photos load for the rows that are on the page, and a small copy replaces each original when it is ready.
  const showPhoto = (item, state) => { if (state?.url || state?.thumb) item.photos = [{ id: item.id, url: state.url, thumb: state.thumb }, ...(item.photos || []).filter(photo => photo.id !== item.id)]; };
  function hydratePhotos() { for (const item of model.items || []) if (!item.photos?.[0]) showPhoto(item, api.photoOf?.(item.id)); }
  function paintPhoto(id, state) {
    const item = model.items?.find(entry => entry.id === id); if (item) showPhoto(item, state);
    const url = state.thumb || state.url; if (!url) return;
    for (const node of main.querySelectorAll(`[data-photo-for="${id}"]`)) {
      const image = document.createElement("img"); image.className = node.className.replace(/\s*\S+--empty/, ""); image.alt = ""; image.src = url; image.dataset.photo = id; image.decoding = "async";
      if (!state.thumb) image.dataset.needsThumb = ""; node.replaceWith(image);
    }
    for (const image of main.querySelectorAll(`img[data-photo="${id}"]`)) { if (image.src !== url) image.src = url; if (state.thumb) image.removeAttribute("data-needs-thumb"); }
  }
  api.onPhoto?.(paintPhoto);
  let moreWatcher;
  function afterInventory() {
    void mountLoaders(main);
    hydratePhotos();
    const wanted = [...main.querySelectorAll("[data-photo-for], img[data-needs-thumb]")].map(node => node.dataset.photoFor || node.dataset.photo);
    if (wanted.length) void api.ensurePhotos?.([...new Set(wanted)]);
    moreWatcher?.disconnect();
    const marker = main.querySelector("[data-load-more]");
    if (!marker || typeof IntersectionObserver === "undefined") return;
    // Two screens ahead of the bottom, so the next page is already there when the person arrives.
    const scrolls = getComputedStyle(main).overflowY !== "visible";
    moreWatcher = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      moreWatcher.disconnect();
      if (dragging) { setTimeout(afterInventory, 300); return; }
      model.visible += PAGE_SIZE; updateInventory();
    }, { root: scrolls ? main : null, rootMargin: "0px 0px 200% 0px" });
    moreWatcher.observe(marker);
  }
  const firstPage = () => { model.visible = PAGE_SIZE; main.scrollTop = 0; };

  function updateInventory() {
    if (dragging) return;
    const focused = main.contains(document.activeElement) && document.activeElement.dataset.focus;
    const scroll = main.scrollTop;
    main.replaceChildren(inventoryScreen(current, model));
    if (current?.name === 'item') {
      const item = model.items?.find(entry => entry.id === current.id);
      if (item) photosFor(current, item).mount(main.firstElementChild);
    }
    main.scrollTop = scroll;
    afterInventory();
    if (focused) {
      const control = Array.from(main.querySelectorAll("[data-focus]"))
        .find((element) => element.dataset.focus === focused);
      (control ?? heading).focus({ preventScroll: true });
    }
  }

  function refresh() {
    const next = refreshTail.then(loadInventory);
    refreshTail = next.catch(() => {});
    return next;
  }

  async function loadInventory() {
    const request = ++latestRefresh;
    const [outbox, items, boxes, webhook] = await Promise.allSettled([
      api.listOutbox(), api.listItems(), api.listBoxes(), api.getIdentifyWebhook(),
    ]);
    if (request !== latestRefresh) return;
    if (webhook.status === "fulfilled") model.webhook = webhook.value;
    model.outboxError = outbox.status === "rejected";
    if (model.outboxError) log(`Outbox error: ${outbox.reason}`);
    else model.outbox = outbox.value;

    model.localOnly = items.status === "rejected" && (items.reason instanceof NotImplementedError || !model.paired);
    model.itemsError = items.status === "rejected" && (!model.localOnly || model.outboxError);
    if (items.status === "fulfilled") {
      model.lastUpdated = new Date();
      const hidden = pendingIds();
      model.items = hidden.size ? items.value.filter(entry => !hidden.has(entry.id)) : items.value;
      if (outbox.status === "fulfilled") {
        const ids = new Set(model.items.map(item => item.id));
        model.items = [...model.items, ...outbox.value.filter(record => record.state !== "uploaded" && !ids.has(record.id) && !ids.has(record.server_id) && !hidden.has(record.id) && !hidden.has(record.server_id)).map(itemFromOutbox)];
      }
    } else if (model.localOnly && outbox.status === "fulfilled") {
      model.items = outbox.value.map(itemFromOutbox)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    } else if (!model.localOnly) {
      log(`Items error: ${items.reason}`);
      if (!model.items && outbox.status === "fulfilled") model.items = outbox.value.map(itemFromOutbox);
    }
    if (boxes.status === "fulfilled") {
      model.boxes = boxes.value;
    } else if (!(boxes.reason instanceof NotImplementedError)) {
      log(`Boxes error: ${boxes.reason}`);
    }
    if (showingTools) tools.update();
    else if (current && !["review", "manual", "item", "create-box", "add-items", "move-item", "label", "scan"].includes(current?.name)) updateInventory();
    // The open Review screen shows an identification; rebuild it when the agent finished or a new photo
    // sent the job back to the queue, unless the person is typing.
    if (["review", "item"].includes(current?.name) && reviewVisit?.review) {
      const fresh = model.items?.find((entry) => entry.id === current.id);
      const typing = main.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
      if (fresh && reviewSignature(fresh) !== reviewVisit.sig && !typing) {
        reviewVisit = undefined;
        navigation.rerender();
        void photoVisit?.photos?.load(); // the refresh replaced the thumbnails' object URLs; reload them, keep the message
      }
    }
    updateSync();
    schedule.update(model.items);
  }

  const tools = captureTools(api, refresh, connection, log);
  tools.attach(model);

  // The camera button opens a small vertical menu: gallery or camera. There is no Capture screen; photos are
  // saved on the phone, queued for upload, and a short message says what happened.
  {
    const button = document.querySelector("nav [data-capture-menu]");
    let toastTimer;
    const toast = (text) => {
      document.querySelector(".toast-bar")?.remove(); clearTimeout(toastTimer);
      const bar = document.createElement("div"); bar.className = "undo-bar toast-bar"; bar.setAttribute("role", "status"); bar.textContent = text; document.body.append(bar);
      toastTimer = setTimeout(() => bar.remove(), 4000);
    };
    const onFiles = async (files) => {
      toast(files.length === 1 ? "Saving photo…" : `Saving ${files.length} photos…`);
      await tools.session.select(files);
      toast(tools.session.message || "Photo saved");
    };
    button?.addEventListener("click", (event) => { event.stopPropagation(); togglePhotoMenu(button, { multiple: true, onFiles }); });
  }
  const navigation = startNavigation({
    main, heading,
    render(frame, { tab, overlay, canBack }) {
      if (scanVisit) { scanVisit.stop(); scanVisit = undefined; }
      if (current?.name !== frame.name) model.notice = "";
      if (model.selecting && model.selectionScreen !== frame.name) { model.selecting = false; model.selected.clear(); model.notice = ""; }
      current = frame;
      if (frame.name === "items" || frame.name === "uploads") { model.itemResults = null; void refresh(); }
      heading.textContent = screenTitles[frame.name];
      back.hidden = !canBack;
      const fullscreen = overlay && !["uploads", "settings"].includes(frame.name);
      back.setAttribute("aria-label", fullscreen ? "Close" : "Back");
      back.replaceChildren(icon(fullscreen ? "close" : "back")); back.setAttribute("aria-label", fullscreen ? "Close" : "Back");
      settings.hidden = fullscreen || frame.name === "settings";
      tabs.hidden = fullscreen;
      for (const button of tabs.querySelectorAll("[data-tab]")) {
        if (button.dataset.tab === tab) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
      }
      actions.replaceChildren();
      showingTools = tools.mount(frame.name, main, actions, model);
      if (!showingTools && ["review", "item"].includes(frame.name)) {
        if (!reviewVisit || reviewVisit.key !== frame.key) {
          reviewVisit = { key: frame.key };
          const visit = reviewVisit;
          main.textContent = "Loading review?";
          const item = model.items?.find((entry) => entry.id === frame.id);
          visit.sig = reviewSignature(item);
          if (item) createReview(api, item).then((review) => {
            if (reviewVisit !== visit || current?.key !== frame.key) return;
            visit.review = review;
            visit.back = mountReview(review, main, actions, { webhook: () => model.webhook, box: () => boxOf(frame.id), photos: photosFor(frame, item), offline: () => offline || model.connection !== "connected", heading,
              onChange: (updated) => { const index = model.items.findIndex((entry) => entry.id === updated.id); if (index >= 0) model.items[index] = updated; } });
            actions.hidden = false;
          }).catch(() => { if (current?.key === frame.key) main.textContent = "Could not load identification."; });
          else main.textContent = "Item unavailable";
        } else if (reviewVisit.review) reviewVisit.back = mountReview(reviewVisit.review, main, actions, { webhook: () => model.webhook, box: () => boxOf(frame.id), photos: photosFor(frame, reviewVisit.review.item), offline: () => offline || model.connection !== "connected", heading, onChange: (updated) => { const index = model.items.findIndex((entry) => entry.id === updated.id); if (index >= 0) model.items[index] = updated; } });
      } else if (!showingTools && frame.name === "manual") {
        reviewVisit = undefined;
        const creating = !frame.id;
        const item = creating ? { fields: [] } : model.items?.find(entry => entry.id === frame.id);
        if (!item) { main.textContent = "Item unavailable"; return; }
        if (!manualVisit || manualVisit.key !== frame.key) {
          manualVisit = { key: frame.key, draft: { name: item.name || "", kind: item.kind || model.identification?.kind || "", notes: item.notes || "" }, touched: false };
          manualVisit.editor = createFieldsEditor(item.fields, { onChange: () => { manualVisit.touched = true; } });
        }
        if (!manualVisit.initial) manualVisit.initial = JSON.stringify(manualVisit.draft);
        const visit = manualVisit;
        const form = document.createElement("form"); form.className = "stack";
        const addInput = (key, label, tag = "input") => {
          const field = document.createElement("div"); field.className = "cables-field";
          const caption = document.createElement("label"); caption.textContent = label; caption.htmlFor = `item-${key}`;
          const input = document.createElement(tag); input.id = caption.htmlFor; input.value = visit.draft[key]; input.placeholder = "Unknown";
          if (creating && key === "name") input.required = true;
          if (key === "kind") input.maxLength = 80;
          input.addEventListener("input", () => { visit.draft[key] = input.value; }); field.append(caption, input); form.append(field);
        };
        addInput("name", "Name"); addInput("kind", "What it is");
        form.append(visit.editor.element);
        addInput("notes", "Notes", "textarea");
        const message = document.createElement("p"); message.setAttribute("role", "status"); form.append(message);
        const save = document.createElement("button"); save.type = "submit"; save.className = "cables-button cables-button--primary"; save.textContent = "Save details"; form.append(save);
        form.addEventListener("submit", async event => {
          event.preventDefault(); save.disabled = true; message.textContent = "Saving\u2026";
          try {
            const clean = Object.fromEntries(Object.entries(visit.draft).map(([key, value]) => [key, value.trim() || null]));
            if (creating && !clean.name) { message.textContent = "Enter a name."; save.disabled = false; return; }
            let fields;
            try { fields = visit.editor.read(); } catch (error) { message.textContent = error.message; save.disabled = false; return; }
            const updated = creating ? await api.createItem({ name: clean.name, notes: clean.notes, kind: clean.kind, fields }) : await api.updateItem(item.id, { name: clean.name, kind: clean.kind, notes: clean.notes, fields });
            model.items = creating ? [updated, ...(model.items || [])] : model.items.map(entry => entry.id === updated.id ? updated : entry); manualVisit = undefined; navigation.back();
          } catch { message.textContent = "Could not save details. Try again."; save.disabled = false; }
        });
        main.replaceChildren(form);
      } else if (!showingTools && frame.name === 'label') {
        main.replaceChildren(mountLabel(model.boxes?.find(b => b.id === frame.id), api));
      } else if (!showingTools && frame.name === 'scan') {
        scanVisit = mountScanner({ api, camera: navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices), Detector: window.BarcodeDetector, open: box => { window.addEventListener('popstate', () => navigation.open('box', { id: box.id }), { once: true }); navigation.back(); } });
        main.replaceChildren(scanVisit.root);
      } else if (!showingTools && ["create-box", "add-items", "move-item"].includes(frame.name)) {
        main.replaceChildren(mountBoxes(frame, model, boxesService, {
          refresh, connected,
          back: (after) => { if (after) window.addEventListener("popstate", after, { once: true }); navigation.back(); },
          open: showCreated,
        }));
      } else if (!showingTools) {
        reviewVisit = undefined; manualVisit = undefined; model.identification = null;
        main.replaceChildren(inventoryScreen(frame, model));
        afterInventory();
        if (frame.name === 'item') { const item = model.items?.find(entry => entry.id === frame.id); if (item) photosFor(frame, item).mount(main.firstElementChild); }
        if (frame.name === "item" && frame.id) api.getIdentification(frame.id).then(result => {
          if (current?.key === frame.key) { model.identification = result; updateInventory(); }
        }).catch(() => { if (current?.key === frame.key) { model.identification = { status: "Unavailable" }; updateInventory(); } });
      }
      actions.hidden = !actions.childElementCount;
      dock.hidden = tabs.hidden && actions.hidden;
      updateSync();
    },
  });
  // Very large text: when the header and the tab bar together would cover over half the screen, let
  // the whole page scroll instead. The size is measured with the dock's own cap lifted so the
  // decision does not flip back and forth.
  {
    const app = document.querySelector(".app");
    const header = document.querySelector(".app-header");
    const dockBar = document.querySelector(".dock");
    const fit = () => {
      app.classList.add("measuring");
      const used = header.offsetHeight + dockBar.offsetHeight;
      app.classList.remove("measuring");
      app.classList.toggle("cramped", used > window.innerHeight * 0.5);
    };
    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(fit);
      observer.observe(header);
      observer.observe(dockBar);
    }
    window.addEventListener("resize", fit);
    fit();
  }
  // One place for every kind of Back: header arrow, gesture, hardware key, browser history.
  navigation.setBlocker(() => {
    if (model.selecting && LISTS.has(current?.name)) { endSelecting(); return true; }
    if (current?.name === "manual" && manualVisit && (manualVisit.touched || JSON.stringify(manualVisit.draft) !== manualVisit.initial)) {
      return !confirm("Discard unsaved changes?");
    }
    return ["review", "item"].includes(current?.name) && Boolean(reviewVisit?.back?.());
  });

  function showCreated(box) {
    const dialog = document.createElement("dialog"); dialog.className = "created-dialog cables-sheet";
    dialog.setAttribute("aria-labelledby", "created-heading");
    const title = document.createElement("h2"); title.id = "created-heading"; title.textContent = "Box created";
    const name = document.createElement("p"); name.textContent = box.label;
    const code = document.createElement("strong"); code.textContent = box.code;
    const preview = document.createElement("div"); preview.className = "label-preview"; preview.innerHTML = labelSvg(box);
    const print = document.createElement("button"); print.className = "cables-button cables-button--primary"; print.textContent = "Print label now";
    const later = document.createElement("button"); later.className = "cables-button"; later.textContent = "Not now";
    dialog.append(title, name, code, preview, print, later); document.body.append(dialog);
    // Give the sheet a history entry so Android Back dismisses only the sheet.
    history.pushState(history.state, "", location.href);
    let popped = false, printRequested = false;
    const onBack = () => { popped = true; if (dialog.open) dialog.close(); };
    window.addEventListener("popstate", onBack, { once: true });
    later.addEventListener("click", () => dialog.close());
    print.addEventListener("click", () => { printRequested = true; dialog.close(); });
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (!popped) {
        window.addEventListener("popstate", () => {
          if (printRequested) navigation.open("label", { id: box.id, trigger: document.querySelector('[data-tab="boxes"]') });
        }, { once: true });
        history.back();
      }
    });
    dialog.showModal(); print.focus();
  }

  main.addEventListener("change", event => {
    if (event.target.dataset.filter) { model.filters[event.target.dataset.filter] = event.target.value; model.itemResults = null; firstPage(); updateInventory(); void search(); }
  });
  main.addEventListener("input", event => {
    if (!event.target.dataset.search) return;
    model.searches[event.target.dataset.search] = event.target.value.slice(0, 300);
    event.target.parentElement.querySelector("[data-clear-search]").hidden = !event.target.value;
    ++searchSequence; firstPage();
    clearTimeout(searchTimer); searchTimer = setTimeout(search, 300);
  });
  main.addEventListener("click", event => {
    if (event.target.closest("[data-toggle-filters]")) { model.filtersOpen = !model.filtersOpen; updateInventory(); main.querySelector("[data-toggle-filters]")?.focus(); }
    if (event.target.closest("[data-clear-search]")) { model.searches[current.name] = ""; clearTimeout(searchTimer); firstPage(); updateInventory(); main.querySelector("[data-search]")?.focus(); void search(); }
    if (event.target.closest("[data-refresh]")) void refresh();
    const quick = event.target.closest("[data-quick]");
    if (quick) {
      const [key, value] = quick.dataset.quick.split(":");
      model.filters[key] = model.filters[key] === value ? "" : value; model.itemResults = null; firstPage(); updateInventory(); void search();
      main.querySelector(`[data-quick="${quick.dataset.quick}"]`)?.focus();
    }
    if (event.target.closest("[data-select-all]")) {
      model.visible = Infinity; updateInventory(); // every match, not only the pages loaded so far
      for (const row of main.querySelectorAll(".cables-row[data-deletable][data-id]")) model.selected.add(row.dataset.id);
      updateInventory();
    }
    const unbox = event.target.closest("[data-remove-from-box]");
    if (unbox) void removeFromBox(unbox.dataset.removeFromBox);
    const outcome = event.target.closest("[data-bulk-disposition]");
    if (outcome) void bulkUpdate({ disposition: outcome.dataset.bulkDisposition }, outcome.textContent);
    const moveTo = event.target.closest("[data-bulk-box]");
    if (moveTo) void bulkUpdate({ box_id: moveTo.dataset.bulkBox || null }, moveTo.dataset.bulkBox ? `Moved to ${moveTo.textContent}` : "Removed from box");
    const everyone = event.target.closest("[data-identify-all]");
    if (everyone && !everyone.disabled) void identifyWaiting(everyone);
    const nudge = event.target.closest("[data-identify-now]");
    if (nudge && !nudge.disabled) void identifyNow(nudge);
    const remove = event.target.closest("[data-delete-item]");
    if (remove && !remove.disabled) void deleteItem(remove);
    const removeBoxButton = event.target.closest("[data-delete-box]");
    if (removeBoxButton && !removeBoxButton.disabled) void deleteBox(removeBoxButton);
    if (event.target.closest("[data-toggle-select]")) { if (model.selecting) endSelecting(); else startSelecting(); }
    if (event.target.closest("[data-cancel-select]")) endSelecting();
    const many = event.target.closest("[data-delete-selected]");
    if (many && !many.disabled) void deleteIds([...model.selected]);
  });

  // Deleting items is undoable for a few seconds: they leave the screen at once, and the server is only
  // told when the Undo bar times out. Closing the app inside that window deletes nothing.
  const UNDO_MS = () => Number(globalThis.CABLES_UNDO_MS ?? 7000);
  let undo = null;   // { ids, items, links, timer, bar }
  const pendingIds = () => new Set(undo?.ids ?? []);

  async function commitUndo() {
    const pending = undo; if (!pending) return;
    undo = null; clearTimeout(pending.timer); pending.bar.remove();
    const failed = [];
    for (const id of pending.ids) {
      try { await api.deleteItem(id); } catch (error) { log(`Delete error: ${error}`); failed.push(id); }
    }
    if (failed.length) {
      model.notice = `Could not delete ${failed.length} of ${pending.ids.length}. They are back in the list.`;
      restoreItems(pending.items.filter(entry => failed.includes(entry.id)), pending.links);
      updateInventory();
    }
    void refresh();
  }
  function restoreItems(items, links) {
    const have = new Set((model.items || []).map(entry => entry.id));
    model.items = [...(model.items || []), ...items.filter(entry => !have.has(entry.id))]
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    for (const box of model.boxes || []) for (const item of items) if (links.get(item.id) === box.id && !box.item_ids.includes(item.id)) box.item_ids.push(item.id);
  }
  function undoDelete() {
    const pending = undo; if (!pending) return;
    undo = null; clearTimeout(pending.timer); pending.bar.remove();
    restoreItems(pending.items, pending.links);
    updateInventory(); void refresh();
  }
  // Hide the items now and show the Undo bar. A second delete first finishes the earlier one. Returns the ids hidden.
  async function removeItems(ids) {
    await commitUndo();
    const items = (model.items || []).filter(entry => ids.includes(entry.id));
    const links = new Map(items.map(entry => [entry.id, entry.box_id]));
    const goneSet = new Set(ids);
    model.items = (model.items || []).filter(entry => !goneSet.has(entry.id));
    if (model.itemResults) model.itemResults = model.itemResults.filter(entry => !goneSet.has(entry.id));
    for (const box of model.boxes || []) box.item_ids = box.item_ids.filter(entry => !goneSet.has(entry));
    for (const id of ids) model.selected.delete(id);
    photoVisit = undefined;
    const bar = document.createElement("div"); bar.className = "undo-bar"; bar.setAttribute("role", "status");
    const text = document.createElement("span");
    text.textContent = ids.length === 1 ? `Deleted ${itemTitle(items[0], "item")}` : `Deleted ${ids.length} items`;
    const button = document.createElement("button"); button.type = "button"; button.className = "cables-button"; button.textContent = "Undo";
    button.onclick = undoDelete;
    bar.append(text, button); document.body.append(bar);
    undo = { ids: [...ids], items, links, bar, timer: setTimeout(() => void commitUndo(), UNDO_MS()) };
    return [...ids];
  }
  addEventListener("pagehide", () => { if (undo) clearTimeout(undo.timer); });
  async function deleteItem(button) {
    const id = button.dataset.deleteItem;
    button.disabled = true;
    await removeItems([id]);
    navigation.back();
    void refresh();
  }
  // Delete boxes after one confirmation. Their items stay and become unboxed.
  async function removeBoxes(ids) {
    const boxes = ids.map(id => model.boxes?.find(entry => entry.id === id)).filter(Boolean);
    const inside = boxes.reduce((sum, entry) => sum + (entry.item_ids?.length || 0), 0);
    const what = ids.length === 1 ? (boxes[0]?.label || "this box") : `${ids.length} boxes`;
    const items = inside ? ` ${inside === 1 ? "Its 1 item stays" : `Their ${inside} items stay`} and ${inside === 1 ? "is" : "are"} no longer in a box.` : "";
    if (!confirm(`Delete ${what}?${items} The printed QR label will stop working. This cannot be undone.`)) return null;
    const gone = [];
    for (const id of ids) {
      try { await api.deleteBox(id); gone.push(id); } catch (error) { log(`Delete error: ${error}`); }
    }
    const goneSet = new Set(gone);
    model.boxes = (model.boxes || []).filter(entry => !goneSet.has(entry.id));
    if (model.boxResults) model.boxResults = model.boxResults.filter(entry => !goneSet.has(entry.id));
    for (const item of model.items || []) if (goneSet.has(item.box_id)) item.box_id = null;
    for (const id of gone) model.selected.delete(id);
    return gone;
  }
  // Ask the agent runner to start now. The job stays queued; the agent claims it over MCP.
  async function identifyNow(button) {
    button.disabled = true;
    try {
      await api.identifyNow(button.dataset.identifyNow);
      model.notice = "Asked the agent to start. It will show up here when it is done.";
      button.textContent = "Asked the agent to start";
    } catch (error) {
      log(`Identify error: ${error}`);
      model.notice = "Could not reach the agent. The item stays queued; try again later.";
    }
    updateInventory();
  }
  const boxOf = (itemId) => model.boxes?.find(entry => entry.id === model.items?.find(item => item.id === itemId)?.box_id) ?? null;
  // Take an item out of its box from the item screen.
  async function removeFromBox(id) {
    try { const updated = await api.updateItem(id, { box_id: null }); const index = model.items.findIndex(entry => entry.id === id); if (index >= 0) model.items[index] = { ...model.items[index], ...updated, box_id: null }; }
    catch (error) { log(`Update error: ${error}`); return; }
    reviewVisit = undefined; navigation.rerender(); void refresh();
  }
  // Apply one change (an outcome, or a box) to every selected item.
  async function bulkUpdate(changes, label) {
    const ids = [...model.selected]; if (!ids.length) return;
    let done = 0;
    for (const id of ids) {
      try {
        const updated = await api.updateItem(id, changes);
        const index = model.items.findIndex(entry => entry.id === id); if (index >= 0) model.items[index] = { ...model.items[index], ...updated };
        done++;
      } catch (error) { log(`Update error: ${error}`); }
    }
    endSelecting();
    model.notice = done === ids.length ? `${label} for ${done} ${done === 1 ? "item" : "items"}` : `Could not update ${ids.length - done} of ${ids.length}. Check the connection and try again.`;
    updateInventory(); void refresh();
  }
  // One webhook covers every queued job, because the agent claims them all.
  async function identifyWaiting(button) {
    const waiting = (model.items || []).filter(item => item.job_status === "queued" && !item.outbox_only);
    button.disabled = true;
    try {
      await api.identifyNow(waiting[0].id);
      model.notice = `Asked the agent to identify ${waiting.length} ${waiting.length === 1 ? "item" : "items"}. Refresh in a minute.`;
    } catch (error) {
      log(`Identify error: ${error}`);
      model.notice = "Could not reach the agent. The items stay queued; try again later.";
    }
    updateInventory();
  }
  async function deleteBox(button) {
    const id = button.dataset.deleteBox;
    button.disabled = true;
    const gone = await removeBoxes([id]);
    if (!gone) { button.disabled = false; return; }
    if (!gone.length) {
      button.disabled = false;
      const note = document.createElement("p"); note.className = "cables-muted"; note.setAttribute("role", "alert");
      note.textContent = "Could not delete the box. Check the connection and try again.";
      button.after(note); return;
    }
    navigation.back();
    void refresh();
  }
  async function deleteIds(ids) {
    const boxes = current?.name === "boxes";
    const gone = await (boxes ? removeBoxes(ids) : removeItems(ids));
    if (!gone) return;
    model.notice = gone.length === ids.length ? "" : `Could not delete ${ids.length - gone.length} of ${ids.length}. Check the connection and try again.`;
    if (gone.length === ids.length) { model.selecting = false; model.selected.clear(); }
    updateInventory(); if (boxes) void refresh();
  }
  function startSelecting(id) {
    model.selecting = true; model.selectionScreen = current?.name; model.selected = new Set(id ? [id] : []); model.notice = "";
    updateInventory();
  }
  function endSelecting() { model.selecting = false; model.selected.clear(); model.notice = ""; updateInventory(); }

  // Gestures on the items and boxes lists: long press selects, swipe left deletes. Both need the server.
  const LONG_PRESS_MS = 500, MOVE_PX = 10, SWIPE_PX = 96;
  const LISTS = new Set(["items", "boxes"]);
  let press = null, swallowClick = false, dragging = false;
  const gestureRow = event => LISTS.has(current?.name) && !model.selecting && connected() ? event.target.closest(".cables-row[data-deletable]") : null;
  const settle = () => setTimeout(() => { swallowClick = false; }, 350);
  main.addEventListener("contextmenu", event => { if (event.target.closest(".cables-row[data-deletable]")) event.preventDefault(); });
  main.addEventListener("pointerdown", event => {
    const row = gestureRow(event);
    if (!row || (event.pointerType === "mouse" && event.button !== 0)) return;
    const state = { row, id: row.dataset.id, x: event.clientX, y: event.clientY, mode: null, dx: 0 };
    state.timer = setTimeout(() => {
      if (press !== state || state.mode) return;
      state.mode = "long"; swallowClick = true; navigator.vibrate?.(20); press = null; startSelecting(state.id);
    }, LONG_PRESS_MS);
    press = state;
  });
  main.addEventListener("pointermove", event => {
    if (!press || press.mode === "long") return;
    const dx = event.clientX - press.x, dy = event.clientY - press.y;
    if (!press.mode) {
      if (Math.abs(dx) < MOVE_PX && Math.abs(dy) < MOVE_PX) return;
      clearTimeout(press.timer);
      if (Math.abs(dx) > Math.abs(dy) && dx < 0) {
        press.mode = "swipe"; dragging = true; press.row.classList.add("dragging");
        try { press.row.setPointerCapture(event.pointerId); } catch { /* the swipe still follows the events it gets */ }
      } else { press = null; return; }
    }
    press.dx = Math.min(0, dx);
    press.row.style.transform = `translateX(${press.dx}px)`;
    press.row.parentElement.classList.toggle("armed", press.dx <= -SWIPE_PX);
  });
  const release = async (event) => {
    const state = press; press = null;
    settle();
    if (!state) return;
    clearTimeout(state.timer);
    if (state.mode !== "swipe") return;
    swallowClick = true;
    const armed = event.type === "pointerup" && state.dx <= -SWIPE_PX;
    state.row.classList.remove("dragging"); state.row.style.transform = ""; state.row.parentElement.classList.remove("armed");
    dragging = false;
    if (armed) await deleteIds([state.id]);
    else updateInventory();
  };
  main.addEventListener("pointerup", release);
  main.addEventListener("pointercancel", release);
  // The click that ends a long press or a swipe must not open the item; in selection mode a tap toggles it.
  main.addEventListener("click", event => {
    if (swallowClick) { swallowClick = false; event.preventDefault(); event.stopPropagation(); return; }
    const row = model.selecting && LISTS.has(current?.name) ? event.target.closest(".cables-row[data-open]") : null;
    if (!row) return;
    event.preventDefault(); event.stopPropagation();
    if (!Object.hasOwn(row.dataset, "deletable")) return;
    const id = row.dataset.id;
    if (model.selected.has(id)) model.selected.delete(id); else model.selected.add(id);
    updateInventory();
  }, true);
  document.addEventListener("visibilitychange", () => { void schedule.visibility(!document.hidden); });
  document.querySelector(".app").addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-open], [data-tab], #back");
    if (!trigger) return;
    const { open, tab, id } = trigger.dataset;
    if (open) navigation.open(open, { id, overlay: overlayScreens.has(open), trigger });
    else if (tab) navigation.tab(tab, trigger);
    else navigation.back();
  });
  window.addEventListener("offline", () => connection("unchecked"));
  window.addEventListener("online", () => connection(model.paired ? "connected" : "unpaired"));

  void api.serverStatus().then(status => {
    model.paired = status.paired; model.baseUrl = status.base_url;
    connection(status.paired ? "connected" : "unpaired");
  }).catch(() => connection("unchecked")).finally(refresh);
  void api.appInfo().then((info) => {
    log(`Data directory: ${info.data_dir}`);
    log(`User agent: ${navigator.userAgent}`);
  }).catch((error) => log(`App info error: ${error}`));
}
