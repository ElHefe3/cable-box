import "./components/status.mjs";
import { itemFromOutbox, NotImplementedError } from "./api.mjs";
import { startNavigation } from "./navigation.mjs";
import { inventoryScreen, overlayScreens, screenTitles } from "./screens/inventory.mjs";
import { captureTools } from "./screens/spike.mjs";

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
  };
  let current;
  let showingTools;
  let latestRefresh = 0;

  function updateSync() {
    const pending = model.outbox?.filter(({ state }) => state !== "uploaded").length ?? 0;
    const connection = navigator.onLine && !offline ? model.connection : "offline";
    sync.update(connection, pending, current?.name === "uploads");
  }

  function connection(status) {
    model.connection = status;
    updateSync();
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

  async function refresh() {
    const request = ++latestRefresh;
    const [outbox, items, boxes] = await Promise.allSettled([
      api.listOutbox(), api.listItems(), api.listBoxes(),
    ]);
    if (request !== latestRefresh) return;
    model.outboxError = outbox.status === "rejected";
    if (model.outboxError) log(`Outbox error: ${outbox.reason}`);
    else model.outbox = outbox.value;

    model.localOnly = items.status === "rejected" && items.reason instanceof NotImplementedError;
    model.itemsError = items.status === "rejected" && (!model.localOnly || model.outboxError);
    if (items.status === "fulfilled") {
      model.items = items.value;
    } else if (model.localOnly && outbox.status === "fulfilled") {
      model.items = outbox.value.map(itemFromOutbox)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    } else if (!model.localOnly) {
      log(`Items error: ${items.reason}`);
    }
    if (boxes.status === "fulfilled") {
      model.boxes = boxes.value;
    } else if (!(boxes.reason instanceof NotImplementedError)) {
      log(`Boxes error: ${boxes.reason}`);
    }
    if (showingTools) tools.update();
    else updateInventory();
    updateSync();
  }

  const tools = captureTools(api, refresh, connection, log);
  const navigation = startNavigation({
    main, heading,
    render(frame, { tab, overlay, canBack }) {
      current = frame;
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
      if (!showingTools) main.replaceChildren(inventoryScreen(frame, model));
      actions.hidden = !actions.childElementCount;
      dock.hidden = tabs.hidden && actions.hidden;
      updateSync();
    },
  });

  document.querySelector(".app").addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-open], [data-tab], #back");
    if (!trigger) return;
    const { open, tab, id } = trigger.dataset;
    if (open) navigation.open(open, { id, overlay: overlayScreens.has(open), trigger });
    else if (tab) navigation.tab(tab, trigger);
    else navigation.back();
  });
  window.addEventListener("offline", () => connection("unchecked"));
  window.addEventListener("online", () => connection(mockConnected ? "connected" : "unchecked"));

  void refresh().then(() => {
    if (model.connection === "checking") connection(mockConnected ? "connected" : "unchecked");
  });
  void api.appInfo().then((info) => {
    log(`Data directory: ${info.data_dir}`);
    log(`User agent: ${navigator.userAgent}`);
  }).catch((error) => log(`App info error: ${error}`));
}
