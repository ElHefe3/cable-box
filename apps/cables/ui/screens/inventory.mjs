import { filterItems } from "./items.mjs";
import { dispositions, statusChip } from "../components/status.mjs";
import { itemDisplayStatus } from "../api.mjs";

export const screenTitles = {
  items: "Items",
  boxes: "Boxes",
  capture: "Capture",
  uploads: "Uploads and identification",
  settings: "Settings",
  pair: "Server pairing",
  review: "Review cable",
  item: "Item details",
  manual: "Cable details",
  photo: "Cable photo",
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
  const url = item.photos?.[0]?.url;
  if (!url) return null;
  const image = element("img", className);
  image.src = url;
  image.alt = alt;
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
    if (["queued", "uploading", "failed"].includes(status)) {
      chips.append(element("span", "cables-chip", "Draft"));
    }
    chips.append(statusChip(status));
    body.append(chips);
  }
  if (thumbnail) button.append(thumbnail);
  const arrow = element("span", "", "›");
  arrow.setAttribute("aria-hidden", "true");
  button.append(body, arrow);
  return button;
}

function itemList(items, displayStatus) {
  return list(items.map((item) => row(
    ["needs_review", "identification_failed"].includes(item.status) ? "review" : "item",
    item.id, item.name || "Unknown cable", item.status === "identification_failed" ? (item.job_error || "Identification did not finish. Open to retry or sort manually.") : `Disposition · ${dispositions[item.disposition]}`,
    displayStatus(item), photo(item, "thumb"),
  )));
}

function card(title, message) {
  const panel = element("section", "cables-card");
  if (title) panel.append(element("h2", "cables-title", title));
  if (message) panel.append(element("p", "cables-copy", message));
  return panel;
}

export function inventoryScreen({ name, id }, { items, boxes, outbox, itemsError, localOnly, filters = {}, identification, connection, offline, lastUpdated }) {
  const content = element("div", "stack");
  const outboxById = new Map(outbox?.map((record) => [record.id, record]));
  const displayStatus = (item) => itemDisplayStatus(item, outboxById.get(item.id));
  const item = items?.find((entry) => entry.id === id);
  const box = boxes?.find((entry) => entry.id === id);
  if (name === "items") {
    const refresh = element("button", "cables-button", "Refresh");
    refresh.type = "button"; refresh.dataset.refresh = ""; refresh.dataset.focus = "refresh";
    content.append(element("p", "cables-muted", lastUpdated ? `Last updated ${lastUpdated.toLocaleTimeString()}` : "Not updated yet"), refresh);
    if (itemsError) {
      const error = card("Couldn’t load items", "The server could not be reached. Photos on this phone are shown below.");
      const retry = element("button", "cables-button", "Try again"); retry.type = "button"; retry.dataset.refresh = "";
      error.append(retry); content.append(error);
    }
    if (items?.length) {
      const controls = element("div", "item-filters");
      for (const [key, label, options] of [
        ["disposition", "Disposition", [["", "All dispositions"], ["undecided", "Undecided"], ["keep", "Keep"], ["recycle", "Recycle"]]],
        ["status", "Status", [["", "All statuses"], ["queued", "Queued"], ["uploading", "Uploading"], ["failed", "Failed"], ["draft", "Draft"], ["identifying", "Identifying"], ["needs_review", "Needs review"], ["confirmed", "Reviewed"]]],
      ]) {
        const field = element("div", "cables-field"), caption = element("label", "", label), select = element("select");
        select.id = `filter-${key}`; select.dataset.filter = key; caption.htmlFor = select.id;
        for (const [value, text] of options) { const option = element("option", "", text); option.value = value; select.append(option); }
        select.value = filters[key] || ""; field.append(caption, select); controls.append(field);
      }
      const filtered = filterItems(items, outbox, filters);
      content.append(controls, filtered.length ? itemList(filtered, displayStatus) : card("No matching items", "Change the filters to see more items."));
    }
    else if (itemsError) { /* The error above remains visible. */ }
    else if (!items) content.append(card("Loading items", "Checking for saved photos."));
    else content.append(card(localOnly ? "No photos on this phone" : "No items yet", "Take a photo to add a cable."));
  } else if (name === "boxes") {
    const actions = element("div", "cables-flow");
    const create = route("create-box", "Create box");
    create.disabled = offline || connection !== "connected" || !navigator.onLine;
    actions.append(route("scan", "Scan box QR"), create);
    if (create.disabled) content.append(element("p", "cables-muted", "Needs a connection to get the box code"));
    content.append(actions);
    if (boxes?.length) {
      content.append(list(boxes.map((entry) => row("box", entry.id, entry.label, entry.code))));
    } else {
      content.append(boxes ? card("No boxes yet", "") : card("Box inventory unavailable", ""));
    }
  } else if (name === "review" || name === "item") {
    if (!item) return card("Item unavailable", "Go back to the list to open another item.");
    const detail = card(item.name || "Unknown cable", `Disposition · ${dispositions[item.disposition]}`);
    detail.append(statusChip(displayStatus(item)));
    const image = photo(item, "photo", "Illustrated cable placeholder");
    if (image) detail.append(image, route("photo", "View photo", { id }));
    if (name === "review") {
      detail.append(element("p", "cables-muted", "Review decisions are not available yet."));
    }
    if (name === "item") {
      const facts = element("dl", "review-facts");
      for (const [label, value] of [["Cable type", item.manual_identification?.cable_type || item.cable_type || identification?.cable_type], ["Connectors", item.manual_identification?.connectors || identification?.connectors?.join(" to ")], ["Length", item.manual_identification?.length || identification?.length], ["Standard", item.manual_identification?.standard || identification?.standard], ["Condition", item.manual_identification?.condition_notes || identification?.condition_notes], ["Notes", item.notes]]) {
        facts.append(element("dt", "", label), element("dd", "", value || "Unknown"));
      }
      for (const extra of (item.photos || []).slice(1)) {
        if (extra.url) { const img = element("img", "photo"); img.src = extra.url; img.alt = "Cable photo"; detail.append(img); }
      }
      detail.append(facts);
      if (item.manual_identification) detail.append(element("p", "cables-muted", "Saved on this phone only"));
      const result = card("Identification", identification ? (identification.reason || `Status ? ${identification.status}`) : "No identification result yet.");
      if (identification?.recommendation && identification.recommendation !== "undecided") result.append(element("p", "cables-copy", `Suggested ? ${identification.recommendation}`));
      content.append(detail, result);
      if (item.status === "confirmed") result.append(route("review", "Review cable", { id }));
      result.append(route("manual", "Edit details", { id }));
      result.append(element("p", "cables-copy", `Box ? ${boxes?.find(entry => entry.id === item.box_id)?.label || "No box"}`), route("move-item", item.box_id ? "Move or remove from box" : "Add to box", { id }));
      return content;
    }
    detail.append(route("manual", "Edit details", { id }));
    content.append(detail);
  } else if (name === "photo") {
    const image = item && photo(item, "photo", "Illustrated cable placeholder");
    content.append(image ?? card("Photo unavailable", ""));
  } else if (name === "box" || name === "manage-box" || name === "label") {
    if (!box) return card("Box unavailable", "Go back to the boxes list.");
    const detail = card(box.label, box.code);
    if (name === "box") {
      detail.append(route("label", "QR label", { id }), route("add-items", "Add items", { id }));
      content.append(detail);
      const members = items?.filter((entry) => box.item_ids.includes(entry.id));
      if (members?.length) {
        for (const member of members) {
          const panel = card(member.name || "Unknown cable", `Disposition ? ${dispositions[member.disposition]}`);
          panel.append(statusChip(displayStatus(member)), route(member.status === "needs_review" ? "review" : "item", "View item", { id: member.id }), route("move-item", "Move or remove", { id: member.id }));
          content.append(panel);
        }
      } else content.append(card("No cables in this box", ""));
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
