import assert from "node:assert/strict";
import { test } from "node:test";
import { openBrowser } from "./browser-harness.mjs";

const setByLabel = (b, label, value) => b.evaluate(`(() => {
  const l = [...document.querySelectorAll("main label")].find(x => x.textContent === ${JSON.stringify(label)});
  const i = document.getElementById(l.htmlFor); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event("input", { bubbles: true }));
})()`);
const clickText = (b, scope, text) => b.evaluate(`[...document.querySelectorAll(${JSON.stringify(scope)})].find(x => x.textContent === ${JSON.stringify(text)}).click()`);

test("the review screen shows the kind and the AI's fields, and edits are marked", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=needs_review");
  await b.contains("main", "USB-C cable");
  await b.click('[data-open="review"]');
  await b.view("Review item");
  await b.contains("main", "Connectors");
  await b.contains("main", "USB-C, USB-C");
  await b.contains("main", "Visible length");
  assert.equal(await b.evaluate(`document.querySelectorAll("main dd .cables-chip").length`), 0, "nothing is marked edited yet");

  await clickText(b, "main button", "Edit details");
  await b.contains("main", "One per line");
  await setByLabel(b, "Visible length", "2 m");
  await clickText(b, "main button", "Add detail");
  await b.evaluate(`(() => { const l = document.getElementById("new-detail-label"), v = document.getElementById("new-detail-value");
    l.value = "Brand"; v.value = "Belkin"; })()`);
  await clickText(b, ".fields-editor button", "Add");
  await b.contains("main", "Brand");
  await clickText(b, "#screen-actions button", "Save details");
  await b.contains("main", "Belkin");
  await b.contains("main", "2 m");
  await b.contains("main", "Your identification");
  assert.equal(await b.evaluate(`document.querySelectorAll("main dd .cables-chip").length`), 2, "the changed and the added field are marked");
  assert.equal(await b.evaluate(`[...document.querySelectorAll("main dt")].some(x => x.textContent === "Connectors")`), true, "untouched fields stay");
  assert.deepEqual(b.exceptions, []);
});

test("an item made by hand can get a kind and details", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=all");
  await b.contains("main", "HDMI cable");
  await b.click('[data-open="manual"]');
  await b.view("Edit details");
  await setByLabel(b, "Name", "Old paperback");
  await setByLabel(b, "What it is", "Paperback book");
  await clickText(b, "main button", "Add detail");
  await b.evaluate(`(() => { document.getElementById("new-detail-label").value = "Author"; document.getElementById("new-detail-value").value = "Le Guin"; })()`);
  await clickText(b, ".fields-editor button", "Add");
  await clickText(b, "main button", "Save details");
  await b.view("Items");
  await b.contains("main", "Old paperback");
  assert.deepEqual(b.exceptions, []);
});

test("the editor sends only what changed and rejects what is not a number", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=all");
  const out = await b.evaluate(`(async () => {
    const { createFieldsEditor, formatValue, newKey } = await import("/fields.mjs");
    const ai = [
      { key: "length", label: "Length", type: "number", value: 2.5, unit: "m", source: "ai" },
      { key: "ends", label: "Ends", type: "list", value: ["XLR", "XLR"], source: "ai" },
      { key: "brand", label: "Brand", type: "text", value: "Sony", source: "ai" },
      { key: "colour", label: "Colour", type: "text", value: "Black", source: "owner" },
    ];
    const editor = createFieldsEditor(ai); document.body.append(editor.element);
    const set = (label, value) => { const l = [...editor.element.querySelectorAll("label")].find(x => x.textContent === label); const i = document.getElementById(l.htmlFor); i.value = value; i.dispatchEvent(new Event("input", { bubbles: true })); };
    const result = { untouched: editor.read() };
    set("Length", "3,5"); result.number = editor.read().find(f => f.key === "length");
    set("Length", "abc"); try { editor.read(); result.error = null; } catch (e) { result.error = e.message; }
    set("Length", "2.5"); set("Ends", "A\\n\\n B \\n"); result.list = editor.read().find(f => f.key === "ends").value;
    set("Brand", ""); result.cleared = editor.read().find(f => f.key === "brand");
    result.keys = [newKey("Paper size (cm)", new Set()), newKey("Brand", new Set(["brand"])), newKey("123", new Set()), newKey("Été", new Set())];
    result.format = [formatValue({ value: 2.5, unit: "m" }), formatValue({ value: null }), formatValue({ value: [] }), formatValue({ value: ["a", "b"] }), formatValue({ value: 0, unit: "kg" })];
    return result;
  })()`);
  const owner = { key: "colour", label: "Colour", type: "text", value: "Black" };
  assert.deepEqual(out.untouched, [owner], "untouched AI fields are not sent; the owner's own are kept");
  assert.equal(out.number.value, 3.5); assert.equal(out.number.unit, "m");
  assert.match(out.error, /^Length: abc is not a number/);
  assert.deepEqual(out.list, ["A", "B"]);
  assert.equal(out.cleared.value, null, "clearing a value means not known");
  assert.deepEqual(out.keys, ["paper_size_cm", "brand_2", "detail", "ete"]);
  assert.deepEqual(out.format, ["2.5 m", "Unknown", "Unknown", "a, b", "0 kg"]);
  assert.deepEqual(b.exceptions, []);
});

test("an unnamed item is called what the agent says it is", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=needs_review");
  await b.contains("main", "USB-C cable");
  assert.equal(await b.evaluate(`[...document.querySelectorAll("main .cables-row strong")].some(x => x.textContent === "USB-C cable")`), true, "the list shows the kind as the title");
  await b.click('[data-open="review"]');
  await b.view("Review item");
  await b.contains("main", "USB-C cable");
  assert.deepEqual(b.exceptions, []);
});

test("price, size and place are one tap away and are saved as the owner's details", async (t) => {
  const b = await openBrowser(t);
  await b.navigate("/?fixture=all");
  await b.contains("main", "HDMI cable");
  await b.click('[data-open="manual"]');
  await b.view("Edit details");
  await setByLabel(b, "Name", "Oak side table");
  await clickText(b, "main .quick-add button", "+ Asking price");
  assert.equal(await b.evaluate(`[...document.querySelectorAll("main .quick-add button")].some(x => x.textContent === "+ Asking price")`), false, "a detail already added is not offered again");
  await setByLabel(b, "Asking price", "450");
  await clickText(b, "main .quick-add button", "+ Where it is");
  await setByLabel(b, "Where it is", "Garage, top shelf");
  await clickText(b, "main button", "Save details");
  await b.view("Items");
  await b.contains("main", "Oak side table");
  assert.deepEqual(b.exceptions, []);
});
