import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../css/tokens.css', import.meta.url), 'utf8');
const palette = selector => {
  const start = css.indexOf(selector);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/--(color-[\w-]+):\s*(#[\da-f]{6})/gi)].map(m => [m[1], m[2]]));
};
const luminance = hex => {
  const channels = hex.match(/[\da-f]{2}/gi).map(v => parseInt(v, 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
};
const ratio = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + .05) / (lo + .05); };
for (const [theme, colors] of [['light', palette('[data-theme="light"]')], ['dark', palette('[data-theme="dark"]')]]) {
  test(`${theme} tokens meet contrast thresholds`, () => {
    const pairs = [
      ...['canvas', 'surface', 'raised'].flatMap(bg => [['text', bg, 4.5], ['muted', bg, 4.5], ['focus', bg, 3], ['control', bg, 3]]),
      ['on-accent', 'accent', 4.5], ['on-accent', 'accent-pressed', 4.5],
      ...['info', 'warning', 'danger', 'success'].map(name => [`${name}-text`, `${name}-bg`, 4.5]),
    ];
    for (const [fg, bg, minimum] of pairs) {
      assert.ok(colors[`color-${fg}`] && colors[`color-${bg}`], `missing ${fg} or ${bg}`);
      const actual = ratio(colors[`color-${fg}`], colors[`color-${bg}`]);
      assert.ok(actual >= minimum, `${fg} on ${bg}: ${actual.toFixed(2)} < ${minimum}`);
    }
  });
}
