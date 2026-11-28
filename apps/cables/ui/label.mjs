import { encodeQr } from './qr.mjs';
import { encodeBoxPayload } from './box-code.mjs';
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function labelSvg(box, layout='sticker') {
  if (!['sticker','sheet'].includes(layout)) throw new TypeError('Unknown label layout');
  const matrix=encodeQr(encodeBoxPayload(box.code)), size=matrix.length+8, pitch=26/size;
  const modules=matrix.flatMap((row,y)=>row.map((v,x)=>v?`M${(x+4)*pitch} ${(y+4)*pitch}h${pitch}v${pitch}h-${pitch}z`:'' )).join('');
  const name=(box.label || 'Box').trim() || 'Box';
  // Conservative character wrapping fits the design's three-line text area.
  const chars=Array.from(name), lines=[]; while(chars.length && lines.length<3) lines.push(chars.splice(0,10).join(''));
  if(chars.length) lines[2]=lines[2].slice(0,9)+'…';
  const label=(x,y)=>`<g class="box-label" transform="translate(${x} ${y})"><rect width="50" height="30" fill="white"${layout==='sheet'?' stroke="#757575" stroke-width="0.2"':''}/><g transform="translate(2 2)" shape-rendering="crispEdges"><path d="${modules}" fill="black"/></g><text x="30" y="7" font-family="sans-serif" font-size="3.5278" font-weight="bold">${lines.map((line,i)=>`<tspan x="30" dy="${i?3.9:0}" textLength="18" lengthAdjust="spacingAndGlyphs">${escape(line)}</tspan>`).join('')}</text><text x="30" y="24" font-family="monospace" font-size="3.175" font-weight="bold">${escape(box.code)}</text></g>`;
  const sheet=layout==='sheet', width=sheet?210:50, height=sheet?297:30;
  const content=sheet?Array.from({length:24},(_,i)=>label(26+(i%3)*54,14.5+Math.floor(i/3)*34)).join(''):label(0,0);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}">${content}</svg>`;
}

