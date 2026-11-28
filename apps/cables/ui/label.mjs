import { encodeQr } from './qr.mjs';
import { encodeBoxPayload } from './box-code.mjs';
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const LINE_CHARS = 9;      // about 18 mm of 10 pt bold sans
const NARROW = /[ilI1.,:;'|!tfjr -]/;
// Rough width in mm of one line at 10 pt bold sans: narrow letters count less, wide ones more.
const lineWidth = (line) => Array.from(line).reduce((sum, ch) => sum + (NARROW.test(ch) ? 1.3 : /[WMmw@]/.test(ch) ? 3.3 : 2.1), 0);
const tooWide = (line) => lineWidth(line) > 18;

/** Wrap a box name for the label: words stay whole, long words break, at most three lines, ellipsis on overflow. */
export function wrapName(raw) {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim() || "Box";
  const lines = [];
  let current = "";
  const push = () => { if (current) lines.push(current); current = ""; };
  for (let word of text.split(" ")) {
    while (Array.from(word).length > LINE_CHARS) {            // break a word longer than a line
      push();
      const chars = Array.from(word);
      lines.push(chars.splice(0, LINE_CHARS).join(""));
      word = chars.join("");
    }
    if (!word) continue;
    if (!current) current = word;
    else if (Array.from(current + " " + word).length <= LINE_CHARS) current += " " + word;
    else { push(); current = word; }
  }
  push();
  if (lines.length <= 3) return lines;
  const kept = lines.slice(0, 3);
  kept[2] = Array.from(kept[2]).slice(0, LINE_CHARS - 1).join("") + "…";
  return kept;
}

export function labelSvg(box, layout='sticker') {
  if (!['sticker','sheet'].includes(layout)) throw new TypeError('Unknown label layout');
  const matrix=encodeQr(encodeBoxPayload(box.code)), size=matrix.length+8, pitch=26/size;
  const modules=matrix.flatMap((row,y)=>row.map((v,x)=>v?`M${(x+4)*pitch} ${(y+4)*pitch}h${pitch}v${pitch}h-${pitch}z`:'' )).join('');
  const name=(box.label || 'Box').trim() || 'Box';
  const lines=wrapName(name);
  const label=(x,y)=>`<g class="box-label" transform="translate(${x} ${y})"><rect width="50" height="30" fill="white"${layout==='sheet'?' stroke="#757575" stroke-width="0.2"':''}/><g transform="translate(2 2)" shape-rendering="crispEdges"><path d="${modules}" fill="black"/></g><text x="30" y="7" font-family="sans-serif" font-size="3.5278" font-weight="bold">${lines.map((line,i)=>`<tspan x="30" dy="${i?3.9:0}"${tooWide(line)?' textLength="18" lengthAdjust="spacingAndGlyphs"':''}>${escape(line)}</tspan>`).join('')}</text><text x="30" y="24" font-family="monospace" font-size="3.175" font-weight="bold">${escape(box.code)}</text></g>`;
  const sheet=layout==='sheet', width=sheet?210:50, height=sheet?297:30;
  const content=sheet?Array.from({length:24},(_,i)=>label(26+(i%3)*54,14.5+Math.floor(i/3)*34)).join(''):label(0,0);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}">${content}</svg>`;
}

