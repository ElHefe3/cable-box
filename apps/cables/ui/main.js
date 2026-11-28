import "./components/status.mjs";
import { itemFromOutbox, NotImplementedError } from "./api.mjs";
import { startNavigation } from "./navigation.mjs";
import { inventoryScreen, overlayScreens, screenTitles } from "./screens/inventory.mjs";
import { createReview } from "./screens/review.mjs";
import { mountReview } from "./screens/review-view.mjs";
import { createBoxes, mountBoxes } from "./screens/boxes.mjs";
import { mountLabel, mountScanner } from './screens/label-scan.mjs';
import { labelSvg } from './label.mjs';
import { captureTools } from "./screens/spike.mjs";
import { createRefreshSchedule } from "./refresh.mjs";

const main = document.querySelector("main");
const heading = document.querySelector("#title");
const back = document.querySelector("#back");
const settings = document.querySelector('[data-open="settings"]');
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
    filters: {},
  };
  const connected = () => navigator.onLine && !offline && model.connection === "connected";
  const boxesService = createBoxes(api, connected);
  let scanVisit;
  let current;
  let showingTools;
  let latestRefresh = 0;
  let reviewVisit;
  let manualVisit;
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

  function updateInventory() {
    const focused = main.contains(document.activeElement) && document.activeElement.dataset.focus;
    const scroll = main.scrollTop;
    main.replaceChildren(inventoryScreen(current, model));
    main.scrollTop = scroll;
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
    const [outbox, items, boxes] = await Promise.allSettled([
      api.listOutbox(), api.listItems(), api.listBoxes(),
    ]);
    if (request !== latestRefresh) return;
    model.outboxError = outbox.status === "rejected";
    if (model.outboxError) log(`Outbox error: ${outbox.reason}`);
    else model.outbox = outbox.value;

    model.localOnly = items.status === "rejected" && (items.reason instanceof NotImplementedError || !model.paired);
    model.itemsError = items.status === "rejected" && (!model.localOnly || model.outboxError);
    if (items.status === "fulfilled") {
      model.lastUpdated = new Date();
      model.items = items.value;
      if (outbox.status === "fulfilled") {
        const ids = new Set(model.items.map(item => item.id));
        model.items = [...model.items, ...outbox.value.filter(record => !ids.has(record.id) && !ids.has(record.server_id)).map(itemFromOutbox)];
      }
    } else if (model.localOnly && outbox.status === "fulfilled") {
      model.items = outbox.value.map(itemFromOutbox)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    } else if (!model.localOnly) {
      log(`Items error: ${items.reason}`);
      if (outbox.status === "fulfilled") model.items = outbox.value.map(itemFromOutbox);
    }
    if (boxes.status === "fulfilled") {
      model.boxes = boxes.value;
    } else if (!(boxes.reason instanceof NotImplementedError)) {
      log(`Boxes error: ${boxes.reason}`);
    }
    if (showingTools) tools.update();
    else if (current && !["review", "manual", "item", "create-box", "add-items", "move-item", "label", "scan"].includes(current?.name)) updateInventory();
    updateSync();
    schedule.update(model.items);
  }

  const tools = captureTools(api, refresh, connection, log);
  const navigation = startNavigation({
    main, heading,
    render(frame, { tab, overlay, canBack }) {
      if (scanVisit) { scanVisit.stop(); scanVisit = undefined; }
      current = frame;
      if (frame.name === "items" || frame.name === "uploads") void refresh();
      heading.textContent = screenTitles[frame.name];
      back.hidden = !canBack;
      const fullscreen = overlay && !["uploads", "settings"].includes(frame.name);
      back.setAttribute("aria-label", fullscreen ? "Close" : "Back");
      back.textContent = fullscreen ? "×" : "←";
      settings.hidden = fullscreen || frame.name === "settings";
      tabs.hidden = fullscreen;
      for (const button of tabs.querySelectorAll("[data-tab]")) {
        if (button.dataset.tab === tab) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
      }
      actions.replaceChildren();
      showingTools = tools.mount(frame.name, main, actions, model);
      if (!showingTools && frame.name === "review") {
        if (!reviewVisit || reviewVisit.key !== frame.key) {
          reviewVisit = { key: frame.key };
          const visit = reviewVisit;
          main.textContent = "Loading review?";
          const item = model.items?.find((entry) => entry.id === frame.id);
          if (item) createReview(api, item).then((review) => {
            if (reviewVisit !== visit || current?.key !== frame.key) return;
            visit.review = review;
            visit.back = mountReview(review, main, actions, { offline: () => offline || model.connection !== "connected", heading,
              onChange: (updated) => { const index = model.items.findIndex((entry) => entry.id === updated.id); if (index >= 0) model.items[index] = updated; } });
            actions.hidden = false;
          }).catch(() => { if (current?.key === frame.key) main.textContent = "Could not load identification."; });
          else main.textContent = "Item unavailable";
        } else if (reviewVisit.review) reviewVisit.back = mountReview(reviewVisit.review, main, actions, { offline: () => offline || model.connection !== "connected", heading, onChange: (updated) => { const index = model.items.findIndex((entry) => entry.id === updated.id); if (index >= 0) model.items[index] = updated; } });
      } else if (!showingTools && frame.name === "manual") {
        reviewVisit = undefined;
        const item = model.items?.find(entry => entry.id === frame.id);
        if (!item) { main.textContent = "Item unavailable"; return; }
        if (!manualVisit || manualVisit.key !== frame.key) manualVisit = { key: frame.key, draft: { name: item.name || "", cable_type: item.manual_identification?.cable_type || item.cable_type || model.identification?.cable_type || "", notes: item.notes || "", connectors: item.manual_identification?.connectors || model.identification?.connectors?.join(" to ") || "", length: item.manual_identification?.length || model.identification?.length || "", standard: item.manual_identification?.standard || model.identification?.standard || "", condition_notes: item.manual_identification?.condition_notes || model.identification?.condition_notes || "" } };
        if (!manualVisit.initial) manualVisit.initial = JSON.stringify(manualVisit.draft);
        const visit = manualVisit;
        const form = document.createElement("form"); form.className = "stack";
        for (const [key, label] of [["name", "Name"], ["cable_type", "Cable type"], ["connectors", "Connectors"], ["length", "Visible length"], ["standard", "Likely standard"], ["condition_notes", "Condition"], ["notes", "Notes"]]) {
          const field = document.createElement("div"); field.className = "cables-field";
          const caption = document.createElement("label"); caption.textContent = label; caption.htmlFor = `item-${key}`;
          const input = document.createElement(key === "notes" ? "textarea" : "input"); input.id = caption.htmlFor; input.value = visit.draft[key]; input.placeholder = "Unknown";
          input.addEventListener("input", () => { visit.draft[key] = input.value; }); field.append(caption, input); form.append(field);
        }
        const notice = document.createElement("p"); notice.className = "cables-muted"; notice.textContent = "Connectors, length, standard and condition: Saved on this phone only"; form.append(notice);
        const message = document.createElement("p"); message.setAttribute("role", "status"); form.append(message);
        const save = document.createElement("button"); save.type = "submit"; save.className = "cables-button cables-button--primary"; save.textContent = "Save details"; form.append(save);
        form.addEventListener("submit", async event => {
          event.preventDefault(); save.disabled = true; message.textContent = "Saving?";
          try {
            const clean = Object.fromEntries(Object.entries(visit.draft).map(([key, value]) => [key, value.trim() || null]));
            const updated = await api.updateItem(item.id, { name: clean.name, cable_type: clean.cable_type, notes: clean.notes,
              manual_identification: { ...item.manual_identification, cable_type: clean.cable_type, connectors: clean.connectors, length: clean.length, standard: clean.standard, condition_notes: clean.condition_notes, notes: clean.notes } });
            model.items = model.items.map(entry => entry.id === updated.id ? updated : entry); manualVisit = undefined; navigation.back();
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
    if (current?.name === "manual" && manualVisit && JSON.stringify(manualVisit.draft) !== manualVisit.initial) {
      return !confirm("Discard unsaved changes?");
    }
    return current?.name === "review" && Boolean(reviewVisit?.back?.());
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
    if (event.target.dataset.filter) { model.filters[event.target.dataset.filter] = event.target.value; updateInventory(); }
  });
  main.addEventListener("click", event => {
    if (event.target.closest("[data-refresh]")) void refresh();
  });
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
