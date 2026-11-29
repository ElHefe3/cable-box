// Item fields. The AI names the kind of thing and chooses its fields; the owner corrects and adds.
// A field is { key, label, type: "text" | "number" | "list", value, unit, source: "ai" | "owner" }.
// Everything here builds DOM with textContent only: the text comes from a model and is never markup.

const node = (tag, className, text) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text != null) element.textContent = text;
  return element;
};

/** What to call an item: the owner's name, else what the agent says it is, else Unknown item. */
export const itemTitle = (item, fallback = 'Unknown item') => item?.name?.trim() || item?.kind?.trim() || fallback;

export const MAX_FIELDS = 20;

/** The value as the owner reads it. Unknown is a normal answer, so it is shown, not hidden. */
export function formatValue(field) {
  const { value, unit } = field;
  if (value == null || value === "" || (Array.isArray(value) && !value.length)) return "Unknown";
  if (Array.isArray(value)) return value.join(", ");
  return unit && typeof value === "number" ? `${value} ${unit}` : String(value);
}

/** A <dl> of the fields, in order. An owner-edited value says so; the rest are the AI's suggestion. */
export function renderFields(fields) {
  const list = node("dl", "review-facts");
  for (const field of fields || []) {
    const term = node("dt", "", field.label);
    const description = node("dd", "", formatValue(field));
    if (field.source === "owner") description.append(" ", node("span", "cables-chip", "Edited"));
    list.append(term, description);
  }
  return list;
}

const slug = (label) => label.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^[^a-z]+/, "").slice(0, 32);

/** A key that is valid for the contract and not yet taken. */
export function newKey(label, taken) {
  const base = slug(label) || "detail";
  let key = base, n = 2;
  while (taken.has(key)) key = `${base}_${n++}`.slice(0, 40);
  return key;
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function valueToInput(field) {
  const { value } = field;
  if (value == null) return "";
  return Array.isArray(value) ? value.join("\n") : String(value);
}

function inputToValue(type, text) {
  const trimmed = text.trim();
  if (type === "list") {
    const entries = trimmed.split(/\r?\n/).map(entry => entry.trim()).filter(Boolean);
    return entries.length ? entries : null;
  }
  if (!trimmed) return null;
  if (type === "number") {
    const number = Number(trimmed.replace(",", "."));
    if (!Number.isFinite(number)) throw new Error(`${trimmed} is not a number`);
    return number;
  }
  return trimmed;
}

/**
 * An editor for the fields of one item. `original` is what the server shows now (agent fields with the
 * owner's edits applied). `read()` returns the owner's list for the server: the fields the owner changed
 * or added, nothing else, so untouched AI suggestions stay the AI's. It throws an Error with a message
 * the person can read when a value is not valid.
 */
// Details people nearly always want when sorting a household: one tap adds them, no typing of the name.
const QUICK_FIELDS = [
  { key: "asking_price", label: "Asking price", type: "number", unit: "R" },
  { key: "size", label: "Size", type: "text" },
  { key: "location", label: "Where it is", type: "text" },
];

export function createFieldsEditor(original, { onChange } = {}) {
  const root = node("div", "stack fields-editor");
  const rows = [];
  let counter = 0;
  const taken = () => new Set(rows.map(row => row.field.key));

  function addRow(field, { added = false } = {}) {
    const id = `field-${counter++}`;
    const row = { field: { ...field }, added, removed: false, id };
    const wrap = node("div", "cables-field");
    const label = node("label", "", field.label); label.htmlFor = id;
    const multi = field.type === "list";
    const input = node(multi ? "textarea" : "input"); input.id = id; input.value = valueToInput(field); input.placeholder = "Unknown";
    if (multi) { input.rows = 3; input.setAttribute("aria-describedby", `${id}-hint`); }
    if (field.type === "number") input.inputMode = "decimal";
    input.addEventListener("input", () => { row.text = input.value; onChange?.(); });
    wrap.append(label, input);
    if (multi) wrap.append(Object.assign(node("p", "cables-muted", "One per line"), { id: `${id}-hint` }));
    if (field.type === "number") {
      const unit = node("input"); unit.id = `${id}-unit`; unit.value = field.unit || ""; unit.placeholder = "Unit"; unit.maxLength = 12;
      unit.setAttribute("aria-label", `${field.label} unit`);
      unit.addEventListener("input", () => { row.unit = unit.value; onChange?.(); });
      wrap.append(unit);
    }
    // The AI's own suggestions are changed, not deleted: clear the value to say it is not known.
    if (added || field.source === "owner") {
      const remove = node("button", "cables-button", "Remove"); remove.type = "button";
      remove.setAttribute("aria-label", `Remove ${field.label}`);
      remove.addEventListener("click", () => { row.removed = true; wrap.remove(); refreshQuick(); onChange?.(); });
      wrap.append(remove);
    }
    row.text = input.value; row.unit = field.unit || "";
    row.element = wrap; rows.push(row); root.insertBefore(wrap, adder);
    return input;
  }

  const adder = node("div", "cables-field");
  const addButton = node("button", "cables-button", "Add detail"); addButton.type = "button";
  const form = node("div", "stack"); form.hidden = true;
  const labelField = node("div", "cables-field"), labelInput = node("input"); labelInput.id = "new-detail-label"; labelInput.maxLength = 40;
  const labelCaption = node("label", "", "Name of the detail"); labelCaption.htmlFor = labelInput.id; labelField.append(labelCaption, labelInput);
  const valueField = node("div", "cables-field"), valueInput = node("input"); valueInput.id = "new-detail-value";
  const valueCaption = node("label", "", "Value"); valueCaption.htmlFor = valueInput.id; valueField.append(valueCaption, valueInput);
  const confirm = node("button", "cables-button", "Add"); confirm.type = "button";
  const cancel = node("button", "cables-button", "Cancel adding"); cancel.type = "button";
  const problem = node("p", "cables-muted"); problem.setAttribute("role", "status");
  const buttons = node("div", "cables-flow"); buttons.append(confirm, cancel);
  form.append(labelField, valueField, buttons, problem);
  const quick = node("div", "cables-flow quick-add");
  function refreshQuick() {
    quick.replaceChildren();
    if (rows.filter(row => !row.removed).length >= MAX_FIELDS) return;
    for (const suggestion of QUICK_FIELDS) {
      if (rows.some(row => !row.removed && row.field.key === suggestion.key)) continue;
      const chip = node("button", "cables-button", `+ ${suggestion.label}`); chip.type = "button";
      chip.addEventListener("click", () => { const input = addRow({ ...suggestion, value: null, source: "owner" }, { added: true }); refreshQuick(); onChange?.(); input.focus(); });
      quick.append(chip);
    }
  }
  adder.append(addButton, form, quick);
  const closeForm = () => { form.hidden = true; addButton.hidden = false; labelInput.value = valueInput.value = ""; problem.textContent = ""; };
  addButton.addEventListener("click", () => {
    if (rows.filter(row => !row.removed).length >= MAX_FIELDS) { addButton.textContent = `Limit of ${MAX_FIELDS} details reached`; addButton.disabled = true; return; }
    form.hidden = false; addButton.hidden = true; labelInput.focus();
  });
  cancel.addEventListener("click", closeForm);
  confirm.addEventListener("click", () => {
    const label = labelInput.value.trim();
    if (!label) { problem.textContent = "Enter a name for the detail."; return; }
    const field = { key: newKey(label, taken()), label: label.slice(0, 40), type: "text", value: valueInput.value.trim() || null, source: "owner" };
    const input = addRow(field, { added: true });
    closeForm(); onChange?.(); input.focus();
  });

  root.append(adder);
  for (const field of original || []) addRow(field);
  refreshQuick();

  return {
    element: root,
    read() {
      const changes = [];
      for (const row of rows) {
        if (row.removed) continue;
        const { field } = row;
        const type = field.type || "text";
        let value;
        try { value = inputToValue(type, row.text); } catch (error) { throw new Error(`${field.label}: ${error.message}`); }
        const unit = type === "number" ? (row.unit.trim() || null) : (field.unit ?? null);
        const edited = row.added || field.source === "owner" || !same(value, field.value) || !same(unit, field.unit);
        if (!edited) continue;
        const out = { key: field.key, label: field.label, type, value };
        if (unit) out.unit = unit;
        changes.push(out);
      }
      return changes;
    },
  };
}

/** Everything about an item the owner could search for, lower-cased. */
export function searchText(item) {
  const parts = [item.name, item.notes, item.kind];
  for (const field of item.fields || []) parts.push(field.label, formatValue(field) === "Unknown" ? "" : formatValue(field));
  return parts.filter(Boolean).join(" ").toLowerCase();
}
