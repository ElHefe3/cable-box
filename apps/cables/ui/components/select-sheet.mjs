import { icon } from "./icons.mjs";

// The phone's own drop-down list cannot be themed, so a <select> is wrapped and its list shown as a
// bottom sheet in the app's colours. The real <select> stays in the page and keeps the value, so
// existing code and tests read it and listen for "change" exactly as before.
export function themedSelect(select) {
  const host = document.createElement("div");
  host.className = "select-host";
  host.append(select);
  host.addEventListener("click", () => { if (!select.disabled) openSheet(select, host); });
  return host;
}

function openSheet(select, host) {
  const dialog = document.createElement("dialog");
  dialog.className = "select-sheet";
  const caption = select.labels?.[0]?.textContent || select.getAttribute("aria-label") || "Choose";
  const title = document.createElement("h2"); title.textContent = caption;
  const list = document.createElement("div"); list.setAttribute("role", "listbox"); list.setAttribute("aria-label", caption);
  let current;
  for (const option of select.options) {
    const row = document.createElement("button");
    row.type = "button"; row.className = "select-sheet__option"; row.setAttribute("role", "option"); row.dataset.value = option.value;
    const selected = option.value === select.value;
    row.setAttribute("aria-selected", String(selected));
    const text = document.createElement("span"); text.textContent = option.textContent;
    row.append(text);
    if (selected) { row.append(icon("check")); current = row; }
    row.addEventListener("click", () => {
      dialog.close();
      if (option.value !== select.value) { select.value = option.value; select.dispatchEvent(new Event("change", { bubbles: true })); }
    });
    list.append(row);
  }
  dialog.append(title, list);
  dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => { dialog.remove(); host.querySelector("select")?.focus({ preventScroll: true }); });
  document.body.append(dialog);
  dialog.showModal();
  current?.scrollIntoView({ block: "center" });
  (current || list.firstElementChild)?.focus({ preventScroll: true });
}
