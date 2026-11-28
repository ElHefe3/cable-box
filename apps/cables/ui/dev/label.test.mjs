import assert from "node:assert/strict";
import { test } from "node:test";
import { labelSvg, wrapName } from "../label.mjs";

test("names wrap at word boundaries", () => {
  assert.deepEqual(wrapName("Desk cables"), ["Desk", "cables"]);
  assert.deepEqual(wrapName("USB-C and HDMI spares"), ["USB-C and", "HDMI", "spares"]);
  assert.deepEqual(wrapName("Box"), ["Box"]);
});

test("a word longer than a line is broken, and overflow is ellipsised on the third line", () => {
  assert.deepEqual(wrapName("Supercalifragilistic"), ["Supercali", "fragilist", "ic"]);
  const lines = wrapName("one two three four five six seven eight");
  assert.equal(lines.length, 3);
  assert.ok(lines[2].endsWith("…"));
  assert.ok(lines.every((line) => Array.from(line).length <= 9));
});

test("blank names fall back to Box and never produce empty lines", () => {
  assert.deepEqual(wrapName("   "), ["Box"]);
  assert.deepEqual(wrapName(""), ["Box"]);
  assert.deepEqual(wrapName("a   b"), ["a b"]);
});

test("the label never stretches a short line to fill the width", () => {
  const svg = labelSvg({ code: "BOX-5VCD", label: "Desk cables" });
  assert.ok(!svg.includes("textLength"), "short lines must keep their natural width");
  assert.ok(svg.includes(">Desk<") && svg.includes(">cables<"));
});

test("a line that would be too wide is compressed to fit, not clipped", () => {
  const svg = labelSvg({ code: "BOX-5VCD", label: "WWWWWWWWW" });
  assert.match(svg, /textLength="18"/);
});
