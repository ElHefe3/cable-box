import { itemTitle } from "../fields.mjs";
export function createBoxes(api, connected) {
  function requireConnection() {
    if (!connected()) throw new Error('Needs a connection to get the box code');
  }
  return {
    async create(label) { requireConnection(); return api.createBox({ label: label.trim() }); },
    async assign(id, boxId) { requireConnection(); return api.updateItem(id, { box_id: boxId }); },
  };
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function mountBoxes(frame, model, service, { refresh, back, open, connected }) {
  const content = el('div', '', 'stack');
  const message = el('p', '', 'cables-muted');
  message.setAttribute('role', 'status');
  const box = model.boxes?.find(b => b.id === frame.id);
  const item = model.items?.find(i => i.id === frame.id);
  const button = (label, action) => {
    const b = el('button', label, 'cables-button'); b.type = 'button';
    b.disabled = !connected();
    b.addEventListener('click', async () => {
      b.disabled = true; message.textContent = 'Saving…';
      try { await action(); await refresh(); back(); }
      catch { message.textContent = 'Could not save changes. Try again.'; b.disabled = !connected(); }
    });
    return b;
  };
  if (frame.name === 'create-box') {
    const form = el('form', '', 'stack');
    const field = el('div', '', 'cables-field');
    const label = el('label', 'Box name'); label.htmlFor = 'box-name';
    const input = el('input'); input.id = 'box-name'; input.required = true; input.maxLength = 120;
    field.append(label, input);
    const submit = el('button', 'Create box', 'cables-button cables-button--primary'); submit.type = 'submit'; submit.disabled = !connected();
    if (!connected()) message.textContent = 'Needs a connection to get the box code';
    form.append(field, message, submit); content.append(form);
    form.addEventListener('submit', async event => {
      event.preventDefault(); if (!connected() || !input.value.trim() || submit.disabled) return;
      submit.disabled = true; message.textContent = 'Creating box…';
      try { const created = await service.create(input.value); await refresh(); back(() => open(created)); }
      catch { message.textContent = 'Could not create box. Try again.'; submit.disabled = !connected(); }
    });
  } else if (frame.name === 'add-items') {
    content.append(el('p', `Choose an item to add to ${box?.label || 'this box'}. Items in another box will be moved.`));
    const available = model.items?.filter(i => i.box_id !== frame.id) || [];
    for (const entry of available) content.append(button(`${itemTitle(entry)} · ${model.boxes?.find(b => b.id === entry.box_id)?.label || 'No box'}`, () => service.assign(entry.id, frame.id)));
    if (!available.length) content.append(el('p', 'No other items available.'));
    content.append(message);
  } else if (frame.name === 'move-item') {
    content.append(el('p', `Choose a box for ${itemTitle(item)}.`));
    if (item?.box_id) content.append(button('No box · Remove from box', () => service.assign(frame.id, null)));
    for (const entry of model.boxes || []) if (entry.id !== item?.box_id) content.append(button(entry.label, () => service.assign(frame.id, entry.id)));
    if (!model.boxes?.length) content.append(el('p', 'No boxes yet. Create a box first.'));
    content.append(message);
  }
  if (frame.name !== 'create-box' && !connected()) message.textContent = 'Connect to save changes';
  return content;
}
