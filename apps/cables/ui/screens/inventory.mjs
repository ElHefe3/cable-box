import { filterItems } from "./items.mjs";
import { themedSelect } from "../components/select-sheet.mjs";
import { dispositions, statusChip } from "../components/status.mjs";
import { itemDisplayStatus } from "../api.mjs";
import { renderFields, searchText, itemTitle } from "../fields.mjs";
import { icon, iconButton } from "../components/icons.mjs";

export const screenTitles = {
  items: "Items",
  boxes: "Boxes",
  capture: "Capture",
  uploads: "Uploads and identification",
  settings: "Settings",
  pair: "Server pairing",
  review: "Review item",
  item: "Item details",
  manual: "Edit details",
  photo: "Photo",
  box: "Box details",
  "create-box": "Create box",
  "manage-box": "Manage box items",
  "add-items": "Add items",
  "move-item": "Move to box",
  "remove-item": "Remove from box",
  label: "Box QR label",
  print: "Print preview",
  scan: "Scan box QR",
  pair: "Pair this phone",
};

export const overlayScreens = new Set(["capture", "uploads", "settings", "pair", "scan", "photo", "print"]);

const slotMessages = {
  "create-box": "Creating boxes is not available yet.",
  "add-items": "Adding items to a box is not available yet.",
  "move-item": "Moving items between boxes is not available yet.",
  "remove-item": "Removing items from a box is not available yet.",
  print: "Printing box labels is not available yet.",
  scan: "Scanning or entering a box code is not available yet.",
  pair: "Device pairing is not available yet.",
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function route(name, label, { id, className = "cables-button" } = {}) {
  const button = element("button", className, label);
  button.type = "button";
  button.dataset.open = name;
  if (id) button.dataset.id = id;
  button.dataset.focus = id ? `${name}:${id}` : name;
  return button;
}

function photo(item, className, alt = "") {
  const first = item.photos?.[0];
  const url = first?.thumb || first?.url;
  // Not loaded yet: a placeholder that main.js fills in when the photo arrives (see data-photo-for).
  if (!url) { if (!item.has_photo) return null; const empty = element(className.includes("thumb") ? "span" : "div", `${className} ${className}--empty`); empty.dataset.photoFor = item.id; empty.setAttribute("aria-hidden", "true"); return empty; }
  const image = element("img", className);
  image.src = url;
  image.alt = alt;
  image.dataset.photo = item.id; // swapped in place when the small copy is ready
  if (className === "thumb") { image.loading = "lazy"; image.decoding = "async"; if (!first.thumb) image.dataset.needsThumb = ""; }
  return image;
}

function list(rows) {
  const ul = element("ul", "rows");
  for (const row of rows) {
    const li = element("li");
    li.append(row);
    ul.append(li);
  }
  return ul;
}

function row(name, id, title, description, status, thumbnail) {
  const button = route(name, "", { id, className: "cables-row" });
  const body = element("span", "cables-row__body");
  body.append(element("strong", "", title), element("span", "cables-muted", description));
  if (status) {
    const chips = element("span", "cables-flow");
    chips.append(statusChip(status));
    body.append(chips);
  }
  if (thumbnail) button.append(thumbnail);
  const arrow = element("span", "", "›");
  arrow.setAttribute("aria-hidden", "true");
  button.append(body, arrow);
  return button;
}

// Rows that can be deleted carry data-deletable (main.js looks for it). While selecting they show a check
// mark and aria-pressed; otherwise they get a red strip behind them that a swipe uncovers.
function selectable(entry, id, { selecting, picked }) {
  entry.dataset.deletable = "";
  if (!selecting) return;
  const on = picked.has(id);
  entry.setAttribute("aria-pressed", String(on));
  const mark = element("span", "select-mark", on ? "\u2713" : ""); mark.setAttribute("aria-hidden", "true");
  entry.prepend(mark);
}

function swipeable(ul, selecting) {
  if (selecting) return ul;
  for (const li of ul.children) {
    if (!Object.hasOwn(li.firstElementChild.dataset, "deletable")) continue;
    li.classList.add("swipe");
    const backing = element("span", "swipe__bg", "Delete"); backing.setAttribute("aria-hidden", "true");
    li.prepend(backing);
  }
  return ul;
}

function selectButton(selecting) {
  const select = iconButton("select", selecting ? "Stop selecting" : "Select items");
  select.dataset.toggleSelect = ""; select.dataset.focus = "select-toggle"; select.setAttribute("aria-pressed", String(selecting));
  return select;
}

// A small menu: an icon button that opens a list of choices. Choices are buttons carrying data-* attributes.
function menu(iconName, label, choices, { disabled = false } = {}) {
  const wrap = element("details", "pop");
  const summary = element("summary", "icon-button cables-icon-button"); summary.setAttribute("aria-label", label); summary.title = label; summary.append(icon(iconName));
  if (disabled) { wrap.classList.add("pop--disabled"); summary.setAttribute("aria-disabled", "true"); }
  const panel = element("div", "pop__panel");
  for (const [text, data] of choices) { const choice = element("button", "cables-button", text); choice.type = "button"; for (const [key, value] of Object.entries(data)) choice.dataset[key] = value; panel.append(choice); }
  wrap.append(summary, panel);
  return wrap;
}

const OUTCOMES = [["Keep", "keep"], ["Sell", "sell"], ["Donate", "donate"], ["Recycle", "recycle"], ["Discard", "discard"], ["Undecided", "undecided"]];

// Actions for what is selected: select all, set the outcome, move to a box, delete, and close.
function selectionBar(picked, connection, { boxes = [], kind = "items" } = {}) {
  const bar = element("div", "selection-bar");
  const count = element("span", "", picked.size ? `${picked.size} selected` : "Tap to select"); count.setAttribute("role", "status"); count.setAttribute("aria-live", "polite");
  const live = !picked.size || connection !== "connected" || !navigator.onLine;
  const all = iconButton("all", "Select all shown"); all.dataset.selectAll = ""; all.dataset.focus = "select-all";
  const remove = iconButton("trash", picked.size ? `Delete ${picked.size}` : "Delete", "cables-icon-button cables-icon-button--danger"); remove.dataset.deleteSelected = ""; remove.dataset.focus = "delete-selected"; remove.disabled = live;
  const cancel = iconButton("close", "Cancel selection"); cancel.dataset.cancelSelect = ""; cancel.dataset.focus = "cancel-select";
  bar.append(count, all);
  if (kind === "items") {
    bar.append(menu("tag", "Set outcome", OUTCOMES.map(([text, value]) => [text, { bulkDisposition: value }]), { disabled: live }));
    bar.append(menu("box", "Move to box", [["No box", { bulkBox: "" }], ...boxes.map(box => [box.label, { bulkBox: box.id }])], { disabled: live }));
  }
  bar.append(remove, cancel);
  return bar;
}

function itemList(items, displayStatus, boxes = [], { selecting = false, picked = new Set() } = {}) {
  const ul = list(items.map((item) => {
    const entry = row(
    ["needs_review", "identification_failed"].includes(item.status) ? "review" : "item",
    item.id, itemTitle(item), [item.box_id ? `In box ${boxes?.find(box => box.id === item.box_id)?.label || "Unknown"}` : "Not in a box",
      item.status === "identification_failed" ? (item.job_error || "Identification did not finish. Open to retry or sort manually.") : item.disposition !== "undecided" ? dispositions[item.disposition] : null].filter(Boolean).join(" · "),
    displayStatus(item), photo(item, "thumb"));
    // Only items that exist on the server can be deleted.
    if (!item.outbox_only) selectable(entry, item.id, { selecting, picked });
    return entry;
  }));
  return swipeable(ul, selecting);
}

export const PAGE_SIZE = 30;

// The rest of the list loads as the person scrolls: when this marker comes within two screens, main.js shows the next page.
function loadMore(remaining) {
  const marker = element("div", "load-more"); marker.dataset.loadMore = ""; marker.setAttribute("role", "status");
  const art = element("span", "load-more__art"); art.dataset.loader = ""; art.setAttribute("aria-hidden", "true");
  marker.append(art, element("span", "", `Loading ${remaining} more…`));
  return marker;
}

// One tap shortcuts: counts that filter the list, and Identify waiting when the server has a webhook.
function quickBar(items, displayStatus, filters, webhook, connection, selecting) {
  if (selecting) return [];
  // Each count is exactly what the chip shows when tapped.
  const count = (key, value) => items.filter(item => key === "status" ? displayStatus(item) === value : key === "disposition" ? item.disposition === value : !item.box_id).length;
  const chips = [
    ["To review", "status", "needs_review"],
    ["Waiting", "status", "job_queued"],
    ["No decision", "disposition", "undecided"],
    ["Keep", "disposition", "keep"],
    ["Sell", "disposition", "sell"],
    ["Recycle", "disposition", "recycle"],
    ["No box", "boxId", "none"],
  ].map(([label, key, value]) => [label, key, value, count(key, value)])
    .filter(([, key, value, count]) => count || filters[key] === value);
  const nodes = [];
  if (chips.length) {
    const strip = element("div", "quick-chips"); strip.setAttribute("role", "group"); strip.setAttribute("aria-label", "Show only");
    for (const [label, key, value, count] of chips) {
      const on = filters[key] === value;
      const chip = element("button", "cables-button", `${label} ${count}`);
      chip.type = "button"; chip.dataset.quick = `${key}:${value}`; chip.dataset.focus = `quick-${value}`; chip.setAttribute("aria-pressed", String(on));
      strip.append(chip);
    }
    const host = element("div", "quick-chips-host"); host.append(strip); nodes.push(host);
  }
  return nodes;
}

// The summary card at the top of Items: how much is identified, and the Identify button when the server has a webhook.
function heroCard(items, displayStatus, webhook, connection, selecting) {
  if (selecting || !items.length) return null;
  const states = items.map(displayStatus);
  const done = states.filter(status => ["needs_review", "confirmed"].includes(status)).length;
  const waiting = items.filter((item, index) => states[index] === "job_queued" && !item.outbox_only).length;
  const review = states.filter(status => status === "needs_review").length;
  const percent = Math.round((done / items.length) * 100);
  const card = element("section", "hero"); card.setAttribute("aria-label", "Summary");
  const text = element("div", "hero__text");
  text.append(element("p", "hero__label", "Your items"));
  const parts = [`${done} identified`]; if (waiting) parts.push(`${waiting} waiting`); if (review) parts.push(`${review} to review`);
  text.append(element("p", "", parts.join(" · ")));
  card.append(element("p", "hero__big", String(items.length)), text);
  const bar = element("div", "hero__bar"); bar.setAttribute("role", "img"); bar.setAttribute("aria-label", `${percent}% identified`);
  const fill = element("span"); fill.style.inlineSize = `${percent}%`; bar.append(fill); card.append(bar);
  if (webhook?.configured && waiting) {
    const go = element("button", "cables-button", `Identify ${waiting} waiting`);
    go.type = "button"; go.dataset.identifyAll = ""; go.dataset.focus = "identify-all";
    go.disabled = connection !== "connected" || !navigator.onLine;
    card.append(go);
  }
  return card;
}

function card(title, message) {
  const panel = element("section", "cables-card");
  if (title) panel.append(element("h2", "cables-title", title));
  if (message) panel.append(element("p", "cables-copy", message));
  return panel;
}

export function inventoryScreen({ name, id }, { items, boxes, outbox, itemsError, localOnly, filters = {}, identification, connection, offline, webhook, lastUpdated, filtersOpen = false, visible = PAGE_SIZE, searches = {}, itemResults, boxResults, searchOffline, selecting = false, selected: picked = new Set(), notice = "" }) {
  const content = element("div", name === "items" ? "stack items-list" : "stack");
  const outboxById = new Map(outbox?.map((record) => [record.id, record]));
  const displayStatus = (item) => itemDisplayStatus(item, outboxById.get(item.id));
  const item = items?.find((entry) => entry.id === id);
  const box = boxes?.find((entry) => entry.id === id);
  let searchFieldNode;
  if (["items", "boxes"].includes(name)) {
    const field = element("div", "cables-field search-field"); searchFieldNode = field;
    const label = element("label", "visually-hidden", `Search ${name}`); label.htmlFor = `search-${name}`;
    const input = element("input"); input.id = label.htmlFor; input.type = "search"; input.placeholder = `Search ${name}`; input.maxLength = 300; input.value = searches[name] || ""; input.dataset.search = name; input.dataset.focus = `search-${name}`;
    const clear = element("button", "search-clear", "\u2715"); clear.type = "button"; clear.dataset.clearSearch = ""; clear.setAttribute("aria-label", "Clear search"); clear.hidden = !input.value;
    field.append(label, input, clear); content.append(field);
  }
  if (name === "items") {
    const hero = heroCard(items || [], displayStatus, webhook, connection, selecting);
    if (hero) content.prepend(hero);
    const active = Object.values(filters).filter(Boolean).length;
    const toggle = iconButton("filter", active ? `Filters (${active})` : "Filters");
    toggle.dataset.toggleFilters = ""; toggle.dataset.focus = "filters-toggle"; toggle.setAttribute("aria-expanded", String(filtersOpen)); toggle.setAttribute("aria-controls", "item-filters");
    if (active) toggle.append(element("span", "icon-badge", String(active)));
    const add = iconButton("plus", "Add item without a photo"); add.dataset.open = "manual"; add.dataset.focus = "manual";
    const searchRow = element("div", "search-row"); searchFieldNode.replaceWith(searchRow);
    searchRow.append(searchFieldNode, toggle, selectButton(selecting), add);
    if (selecting) content.append(selectionBar(picked, connection, { boxes }));
    if (notice) { const note = element("p", "cables-copy", notice); note.setAttribute("role", "status"); content.append(note); }
    if (itemsError) {
      const error = card("Couldn’t load items", "The server could not be reached. Photos on this phone are shown below.");
      const retry = element("button", "cables-button", "Try again"); retry.type = "button"; retry.dataset.refresh = "";
      error.append(retry); content.append(error);
    }
    {
      const controls = element("div", "item-filters"); controls.id = "item-filters"; controls.hidden = !filtersOpen;
      const selected = [];
      for (const [key, label, options] of [
        ["boxId", "Box", [["", "All boxes"], ["none", "Not in a box"], ...(boxes || []).map(box => [box.id, box.label])]],
        ["disposition", "Decision", [["", "Any decision"], ["undecided", "No decision yet"], ["decided", "Decided (any)"], ["keep", "Keep"], ["sell", "Sell"], ["donate", "Donate"], ["recycle", "Recycle"], ["discard", "Discard"]]],
        ["status", "Status", [["", "All statuses"], ["queued", "Queued"], ["uploading", "Uploading"], ["failed", "Failed"], ["draft", "Draft"], ["job_queued", "Waiting for identification"], ["identifying", "Identifying"], ["needs_review", "To review (identified, not confirmed)"], ["confirmed", "Reviewed"]]],
      ]) {
        const field = element("div", "cables-field"), caption = element("label", "", label), select = element("select");
        select.id = `filter-${key}`; select.dataset.filter = key; caption.htmlFor = select.id;
        for (const [value, text] of options) { const option = element("option", "", text); option.value = value; select.append(option); }
        select.value = filters[key] || ""; select.dataset.focus = `filter-${key}`; if (select.value) selected.push(`${label}: ${select.selectedOptions[0].textContent}`); field.append(caption, themedSelect(select)); controls.append(field);
      }
      const query = (searches.items || "").trim().toLowerCase();
      const local = filterItems(items || [], outbox, filters).filter(item => !query || searchText(item).includes(query));
      const filtered = itemResults ?? local;
      const count = element("p", "cables-muted", `${filtered.length} ${filtered.length === 1 ? "result" : "results"}, ${lastUpdated ? `updated ${lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })}` : "not updated yet"}${searchOffline ? " ? Searching items already on this phone" : ""}`); count.setAttribute("role", "status"); count.setAttribute("aria-live", "polite");
      content.append(controls);
      content.append(...quickBar(items || [], displayStatus, filters, webhook, connection, selecting));
      if (selected.length) content.append(element("p", "cables-muted filter-summary", selected.join(", ")));
      if (items?.length || searches.items || filters.status || filters.disposition || filters.boxId) {
        content.append(count, filtered.length ? itemList(filtered.slice(0, visible), displayStatus, boxes, { selecting, picked }) : card("No matching items", query ? `No results for \u201c${searches.items}\u201d. Clear search to see more.` : "Change the filters or clear search to see more items."));
        if (filtered.length > visible) content.append(loadMore(filtered.length - visible));
      } else if (itemsError) { /* The error above remains visible. */ }
      else if (!items) { const loading = card("Loading items", "Checking for saved photos."); const art = element("span", "load-more__art"); art.dataset.loader = ""; art.setAttribute("aria-hidden", "true"); loading.prepend(art); content.append(loading); }
      else content.append(card(localOnly ? "No photos on this phone" : "No items yet", "Take a photo to add an item."));
    }
  } else if (name === "boxes") {
    const create = iconButton("plus", "Create box"); create.dataset.open = "create-box"; create.dataset.focus = "create-box";
    create.disabled = offline || connection !== "connected" || !navigator.onLine;
    const scan = iconButton("scan", "Scan box QR"); scan.dataset.open = "scan"; scan.dataset.focus = "scan";
    const searchRow = element("div", "search-row"); searchFieldNode.replaceWith(searchRow);
    searchRow.append(searchFieldNode, scan, create, selectButton(selecting));
    if (create.disabled) content.append(element("p", "cables-muted", "Needs a connection to get the box code"));
    if (selecting) content.append(selectionBar(picked, connection, { kind: "boxes" }));
    if (notice) { const note = element("p", "cables-copy", notice); note.setAttribute("role", "status"); content.append(note); }
    const query = (searches.boxes || "").trim().toLowerCase();
    const found = boxResults ?? boxes?.filter(box => !query || box.label.toLowerCase().includes(query));
    const count = element("p", "cables-muted", `${found?.length || 0} ${(found?.length || 0) === 1 ? "result" : "results"}${searchOffline ? " ? Searching boxes already on this phone" : ""}`); count.setAttribute("role", "status"); count.setAttribute("aria-live", "polite"); content.append(count);
    if (found?.length) {
      content.append(swipeable(list(found.map((entry) => {
        const line = row("box", entry.id, entry.label, `${entry.code} \u00b7 ${entry.item_ids?.length ?? 0} ${entry.item_ids?.length === 1 ? "item" : "items"}`);
        selectable(line, entry.id, { selecting, picked });
        return line;
      })), selecting));
    } else {
      content.append(boxes ? card(query ? "No matching boxes" : "No boxes yet", query ? `No results for “${searches.boxes}”. Clear search to see more.` : "") : card("Box inventory unavailable", ""));
    }
  } else if (name === "review" || name === "item") {
    if (!item) return card("Item unavailable", "Go back to the list to open another item.");
    const detail = card(itemTitle(item), `Disposition · ${dispositions[item.disposition]}`);
    detail.append(statusChip(displayStatus(item)));
    if (!item.photos?.length) detail.append(element("p", "cables-muted", "This item has no photo. You can add one later using Add another photo."));
    const image = photo(item, "photo", "Illustrated item placeholder");
    if (image) detail.append(image, route("photo", "View photo", { id }));
    if (name === "review") {
      detail.append(element("p", "cables-muted", "Review decisions are not available yet."));
    }
    if (name === "item") {
      const kind = item.kind || identification?.kind;
      if (kind) detail.append(element("p", "cables-copy", `Kind · ${kind}`));
      const facts = renderFields(item.fields);
      if (item.notes) facts.append(element("dt", "", "Notes"), element("dd", "", item.notes));
      detail.append(facts);
      if (!item.fields?.length && !item.notes) detail.append(element("p", "cables-muted", "No details yet. Edit details to add some."));
      else if (item.fields?.some(field => field.source === "ai")) detail.append(element("p", "cables-muted", "Details marked by the AI are suggestions. Edit any that are wrong."));
      const result = card("Identification", identification ? (identification.reason || `Status: ${identification.status}`) : "No identification result yet.");
      if (identification?.recommendation && identification.recommendation !== "undecided") result.append(element("p", "cables-copy", `Suggested: ${identification.recommendation}`));
      content.append(detail, result);
      if (item.status === "confirmed") result.append(route("review", "Review item", { id }));
      result.append(route("manual", "Edit details", { id }));
      if (webhook?.configured && item.job_status === "queued" && !item.outbox_only) {
        const now = element("button", "cables-button cables-button--primary", "Identify now");
        now.type = "button"; now.dataset.identifyNow = id; now.dataset.focus = `identify:${id}`;
        now.disabled = connection !== "connected" || !navigator.onLine;
        result.append(now);
        if (notice) { const note = element("p", "cables-copy", notice); note.setAttribute("role", "status"); result.append(note); }
      }
      if (!item.outbox_only) {
        const remove = element("button", "cables-button cables-button--danger", "Delete item");
        remove.type = "button"; remove.dataset.deleteItem = id; remove.dataset.focus = `delete:${id}`;
        remove.disabled = connection !== "connected" || !navigator.onLine;
        content.append(remove);
        if (remove.disabled) content.append(element("p", "cables-muted", "Deleting needs a connection to the server"));
      }
      result.append(element("p", "cables-copy", `Box: ${boxes?.find(entry => entry.id === item.box_id)?.label || "No box"}`), route("move-item", item.box_id ? "Move or remove from box" : "Add to box", { id }));
      return content;
    }
    detail.append(route("manual", "Edit details", { id }));
    content.append(detail);
  } else if (name === "photo") {
    const image = item && photo(item, "photo", "Illustrated item placeholder");
    content.append(image ?? card("Photo unavailable", ""));
  } else if (name === "box" || name === "manage-box" || name === "label") {
    if (!box) return card("Box unavailable", "Go back to the boxes list.");
    const detail = card(box.label, box.code);
    if (name === "box") {
      detail.append(route("label", "QR label", { id }), route("add-items", "Add items", { id }));
      content.append(detail);
      const removeBox = element("button", "cables-button cables-button--danger", "Delete box");
      removeBox.type = "button"; removeBox.dataset.deleteBox = id; removeBox.dataset.focus = `delete-box:${id}`;
      removeBox.disabled = connection !== "connected" || !navigator.onLine;
      content.append(removeBox);
      if (removeBox.disabled) content.append(element("p", "cables-muted", "Deleting needs a connection to the server"));
      const members = items?.filter((entry) => box.item_ids.includes(entry.id));
      if (members?.length) {
        for (const member of members) {
          const panel = card(itemTitle(member), `Disposition · ${dispositions[member.disposition]}`);
          panel.append(statusChip(displayStatus(member)), route(member.status === "needs_review" ? "review" : "item", "View item", { id: member.id }), route("move-item", "Move or remove", { id: member.id }));
          content.append(panel);
        }
      } else content.append(card("No items in this box", ""));
    } else if (name === "manage-box") {
      detail.append(route("add-items", "Add items", { id }), route("move-item", "Move to box", { id }),
        route("remove-item", "Remove from box", { id }));
      content.append(detail);
    } else {
      detail.append(element("p", "cables-muted", "QR labels are not available yet."), route("print", "Print preview", { id }));
      content.append(detail);
    }
  } else {
    content.append(card("", slotMessages[name]));
  }
  return content;
}
