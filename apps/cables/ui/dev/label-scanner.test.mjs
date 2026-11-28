import { test } from 'node:test';
import assert from 'node:assert/strict';
import { labelSvg } from '../label.mjs';
import { createScanner } from '../scanner.mjs';

test('label SVG has physical dimensions, escaped text, and 24 sheet labels', () => {
 const box={label:'Desk & cables',code:'BOX-7K3M'};
 const sticker=labelSvg(box,'sticker'), sheet=labelSvg(box,'sheet');
 assert.match(sticker,/width="50mm" height="30mm"/); assert.match(sticker,/Desk &amp;/);
 assert.match(sheet,/width="210mm" height="297mm"/); assert.equal((sheet.match(/class="box-label"/g)||[]).length,24);
});

test('scanner validates manual and detected input and stops an acquired stream', async () => {
 let stopped=0, delivered=[];
 const stream={getTracks:()=>[{stop:()=>stopped++}]};
 const scanner=createScanner({getUserMedia:async()=>stream, Detector:class {async detect(){return []}}, schedule:()=>0, cancel:()=>{}, onCode:c=>delivered.push(c), onMessage:()=>{}});
 assert.equal(scanner.manual('bad'),false); assert.equal(scanner.manual('7k3m'),true); assert.deepEqual(delivered,['BOX-7K3M']);
 await scanner.start({play:async()=>{}}); scanner.stop(); assert.equal(stopped,1);
});


test('camera errors and unsupported detector provide manual fallback', async () => {
  for (const [name,expected] of [['NotAllowedError','permission denied'],['NotFoundError','No camera'],['Other','Could not start']]) {
    const messages=[]; const scanner=createScanner({getUserMedia:async()=>{throw Object.assign(new Error(),{name})},Detector:class {},schedule:()=>0,cancel:()=>{},onCode:()=>{},onMessage:m=>messages.push(m)});
    await scanner.start({}); assert.match(messages.at(-1),new RegExp(expected,'i'));
  }
  const messages=[]; const scanner=createScanner({getUserMedia:undefined,Detector:undefined,schedule:()=>0,cancel:()=>{},onCode:()=>{},onMessage:m=>messages.push(m)});
  await scanner.start({}); assert.match(messages[0],/unsupported.*enter/i);
});

test('stream acquired after leaving is stopped and detection accepts only payloads', async () => {
  let release, stopped=0, scheduled, codes=[],messages=[];
  const pending=new Promise(resolve=>release=resolve);
  const scanner=createScanner({getUserMedia:()=>pending,Detector:class {async detect(){return [{rawValue:'cables://box/BOX-7K3M'}]}},schedule:cb=>(scheduled=cb,1),cancel:()=>{},onCode:c=>codes.push(c),onMessage:m=>messages.push(m)});
  const start=scanner.start({play:async()=>{}}); scanner.stop(); release({getTracks:()=>[{stop:()=>stopped++}]}); await start; assert.equal(stopped,1);
  const live=createScanner({getUserMedia:async()=>({getTracks:()=>[{stop:()=>stopped++}]}),Detector:class {async detect(){return [{rawValue:'cables://box/BOX-7K3M'}]}},schedule:cb=>(scheduled=cb,1),cancel:()=>{},onCode:c=>codes.push(c),onMessage:m=>messages.push(m)});
  await live.start({play:async()=>{}}); await scheduled(); assert.deepEqual(codes,['BOX-7K3M']); live.stop(); assert.equal(stopped,2);
});
