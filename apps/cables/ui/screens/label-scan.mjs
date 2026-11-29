import { labelSvg } from '../label.mjs';
import { themedSelect } from '../components/select-sheet.mjs';
import { createScanner } from '../scanner.mjs';

export function mountLabel(box, api) {
  const root=document.createElement('div'); root.className='stack';
  if(!box){root.textContent='Box unavailable';return root;}
  const name=document.createElement('p');name.textContent=`${box.label} · ${box.code}`;
  const preview=document.createElement('div');preview.className='label-preview';preview.innerHTML=labelSvg(box);
  const field=document.createElement('label');field.textContent='Label layout';
  const select=document.createElement('select');select.setAttribute('aria-label','Label layout');
  for(const [value,text] of [['sticker','50 × 30 mm sticker'],['sheet','A4 sheet · 24 labels']]){const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option);}
  field.append(themedSelect(select));
  const status=document.createElement('p');status.setAttribute('role','status');
  const print=document.createElement('button');print.className='cables-button cables-button--primary';print.textContent='Print label now';
  const save=document.createElement('button');save.className='cables-button';save.textContent='Save label';
  async function saveLabel(){try {await api.saveLabel(labelSvg(box,select.value),select.value);status.textContent='Label download requested.';}catch{status.textContent='Could not save the label.';}}
  save.onclick=saveLabel;
  print.onclick=async()=>{try {await api.printLabel(labelSvg(box,select.value),select.value);status.textContent='Print requested.';}catch(error){if(error.code==='NOT_IMPLEMENTED'){print.textContent='Save label';print.onclick=saveLabel;await saveLabel();}else status.textContent='Could not print the label. Try saving it.';}};
  root.append(name,preview,field,status,print,save);return root;
}
export function mountScanner({api, open, camera, Detector}) {
  const root=document.createElement('div');root.className='stack scanner-screen';
  const video=document.createElement('video');video.className='scanner-video';video.autoplay=true;video.muted=true;video.playsInline=true;
  const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Starting camera…';
  const form=document.createElement('form');form.className='stack';
  const label=document.createElement('label');label.textContent='Enter box code';label.htmlFor='manual-box-code';
  const input=document.createElement('input');input.id='manual-box-code';input.placeholder='BOX-7K3M';input.autocomplete='off';
  const submit=document.createElement('button');submit.className='cables-button';submit.textContent='Open box';submit.type='submit';
  form.append(label,input,submit);root.append(video,status,form);
  let looking=false;
  const scanner=createScanner({getUserMedia:camera,Detector,onMessage:message=>{if(!looking)status.textContent=message;},onCode:async code=>{
    if(looking)return;looking=true;status.textContent='Looking up box…';
    try {const boxes=await api.listBoxes();if(!root.isConnected)return;const box=boxes.find(b=>b.code===code);if(box){scanner.stop();open(box);}else status.textContent='Box not found. Check the code and try again.';}
    catch {if(root.isConnected)status.textContent='Box unavailable offline. Connect and try again.';} finally {looking=false;}
  }});
  form.onsubmit=event=>{event.preventDefault();scanner.manual(input.value);};
  void scanner.start(video);return {root,stop:scanner.stop};
}

