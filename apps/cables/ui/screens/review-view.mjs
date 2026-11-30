import { renderFields, createFieldsEditor, itemTitle } from '../fields.mjs';
import { icon, iconButton } from '../components/icons.mjs';

// Tap the photo to see it large; tap outside it or press Close to dismiss.
function openPhoto(url) {
  const dialog = document.createElement('dialog'); dialog.className = 'cables-sheet photo-dialog';
  const image = document.createElement('img'); image.className = 'photo'; image.src = url; image.alt = 'Photo';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'cables-button'; close.textContent = 'Close photo'; close.onclick = () => dialog.close();
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.append(image, close); document.body.append(dialog); dialog.addEventListener('close', () => dialog.remove()); dialog.showModal(); close.focus();
}


// Ask the agent to look again. The hint is optional; an empty one just re-runs the identification.
const HINT_MAX = 500;
function askAgainDialog(onSubmit) {
  const dialog = document.createElement('dialog'); dialog.className = 'cables-sheet resubmit-dialog';
  const form = document.createElement('form'); form.method = 'dialog'; form.className = 'stack';
  const title = document.createElement('h2'); title.className = 'cables-title'; title.textContent = 'Identify again';
  const field = document.createElement('div'); field.className = 'cables-field';
  const label = document.createElement('label'); label.htmlFor = 'resubmit-hint'; label.textContent = 'Hint for the agent (optional)';
  const hint = document.createElement('textarea'); hint.id = 'resubmit-hint'; hint.maxLength = HINT_MAX; hint.rows = 3; hint.placeholder = 'For example: this is a laptop charger, check the voltage';
  field.append(label, hint);
  const actions = document.createElement('div'); actions.className = 'cables-sheet__actions';
  const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'cables-button'; cancel.textContent = 'Cancel'; cancel.onclick = () => dialog.close();
  const go = document.createElement('button'); go.type = 'submit'; go.className = 'cables-button cables-button--primary'; go.textContent = 'Identify again';
  actions.append(cancel, go); form.append(title, field, actions); dialog.append(form);
  form.addEventListener('submit', event => { event.preventDefault(); const text = hint.value.trim(); dialog.close(); onSubmit(text); });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog); dialog.showModal(); hint.focus();
}

const node = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (label, action) => { const b = node('button', 'cables-button', label); b.type = 'button'; b.addEventListener('click', action); return b; };
const card = (title) => { const c = node('section', 'cables-card'); c.append(node('h2', 'cables-title', title)); return c; };

export function mountReview(review, main, actions, { offline, onChange, heading, photos, box: getBox, webhook: getWebhook }) {
  let mode = 'review', message = '', busy = false, edit = null;
  const result = review.result || {};
  const isHuman = result.status === 'needs-human' || result.needs_human;
  const hasFacts = () => Boolean(review.item.kind || review.item.fields?.length);
  const unknown = () => result.status === 'done' && !hasFacts();
  // The owner has corrected or added something: the AI's suggestion no longer describes what is shown.
  const edited = () => review.item.fields?.some(field => field.source === 'owner') || Boolean(review.item.kind && result.kind && review.item.kind !== result.kind);
  const suggestionFor = () => !isHuman && !unknown() && !edited() && ['keep', 'recycle'].includes(result.recommendation) && result.reason?.trim();
  const connected = () => !offline() && navigator.onLine;
  const startEdit = () => {
    const state = { dirty: false, kind: review.item.kind || '', notes: review.item.notes || '' };
    state.editor = createFieldsEditor(review.item.fields, { onChange: () => { state.dirty = true; } });
    edit = state; mode = 'edit'; render();
  };
  function render() {
    const suggestion = suggestionFor();
    main.replaceChildren(); actions.replaceChildren(); actions.hidden = false;
    const stack = node('div', 'stack'); main.append(stack);
    if (mode === 'photo') {
      const img = node('img', 'photo'); img.src = review.item.photos?.[0]?.url || ''; img.alt = 'Illustrated item placeholder'; stack.append(img, button('Back to review', () => { mode = 'review'; render(); })); return;
    }
    if (mode === 'edit') {
      stack.append(node('p', 'cables-muted', `Disposition · ${review.item.disposition}`));
      const kindWrap = node('div', 'cables-field'), kind = node('input'); kind.id = 'review-kind'; kind.value = edit.kind; kind.placeholder = 'Unknown'; kind.maxLength = 80;
      kind.addEventListener('input', () => { edit.kind = kind.value; edit.dirty = true; });
      const kindLabel = node('label', '', 'What it is'); kindLabel.htmlFor = kind.id; kindWrap.append(kindLabel, kind); stack.append(kindWrap);
      stack.append(edit.editor.element);
      const notes = node('div', 'cables-field'), input = node('textarea'); input.id = 'review-notes'; input.value = edit.notes; input.addEventListener('input', () => { edit.notes = input.value; edit.dirty = true; });
      const label = node('label', '', 'Notes'); label.htmlFor = input.id; notes.append(label, input); stack.append(notes);
      const save = button('Save details', async () => {
        let fields;
        try { fields = edit.editor.read(); } catch (error) { message = error.message; render(); return; }
        busy = true; render();
        try { await review.saveDetails({ kind: edit.kind.trim() || null, notes: edit.notes.trim() || null, fields }); mode = 'review'; edit = null; message = 'Details saved'; onChange(review.item); } catch { message = 'Could not save details. Try again.'; }
        busy = false; render();
      });
      save.disabled = busy || !connected(); actions.append(save, button('Cancel', () => { if (edit.dirty && !confirm('Discard unsaved changes?')) return; mode = 'review'; edit = null; render(); }));
      if (!connected()) stack.append(node('p', 'cables-muted', 'Connect to save changes'));
      if (message) { const p = node('p', 'cables-copy', message); p.setAttribute('role', 'status'); stack.append(p); } return;
    }
    if (!connected()) stack.append(node('p', 'cables-muted', 'Offline · Connect to save changes'));
    const item = review.item;
    const reason = result.needs_human_reason || result.reason;
    const failed = item.status === 'identification_failed';
    const hero = node('section', 'cables-card item-card');
    if (item.photos?.[0]?.url) {
      const shot = node('button', 'item-photo'); shot.type = 'button'; shot.setAttribute('aria-label', 'Enlarge photo');
      const img = node('img'); img.src = item.photos[0].url; img.alt = ''; shot.append(img);
      shot.addEventListener('click', () => openPhoto(item.photos[0].url)); hero.append(shot);
    }
    const head = node('div', 'item-head'), text = node('div', 'item-head__text');
    text.append(node('h2', 'cables-title', itemTitle(item)), node('p', 'cables-muted', [item.status === 'confirmed' ? 'Reviewed' : (!item.job_status && !item.result && !result.status) ? 'Draft' : 'Needs review', item.disposition !== 'undecided' ? item.disposition[0].toUpperCase() + item.disposition.slice(1) : null].filter(Boolean).join(' · ')));
    // The pencil opens the full editor (name, kind, details, notes).
    const pencil = iconButton('edit', unknown() ? 'Enter details' : 'Edit details'); pencil.dataset.open = 'manual'; pencil.dataset.id = item.id; pencil.dataset.focus = `manual:${item.id}`;
    head.append(text, pencil); hero.append(head);
    const why = failed ? `${item.job_error || 'The identification job did not finish.'} Retry identification or sort this item yourself.` : isHuman ? (reason || 'Check the photo and add any details you know') : unknown() ? 'Enter any details you know. The AI couldn’t identify this item.' : edited() ? 'Details changed. Choose a disposition.' : suggestion ? result.reason : reason || 'No reason was provided';
    hero.append(node('p', 'cables-copy', why));
    if (!item.photos?.length) hero.append(node('p', 'cables-muted', 'This item has no photo. Tap + under Photos to add one.'));
    if (getWebhook?.()?.configured && item.job_status === 'queued') {
      const now = button('Identify now', () => {}); now.classList.add('cables-button--primary'); now.dataset.identifyNow = item.id; now.dataset.focus = `identify:${item.id}`; now.disabled = !connected(); hero.append(now);
    }
    if (failed) {
      const retry = button(busy ? 'Retrying…' : 'Retry identification', async () => { busy = true; message = 'Retrying identification…'; render(); try { await review.retry(); message = 'Identification queued.'; onChange(review.item); } catch { message = 'Could not retry identification. Check your connection or refresh and try again.'; } busy = false; render(); });
      retry.disabled = busy || !connected(); hero.append(retry);
    }
    if (item.job_prompt) hero.append(node('p', 'cables-muted', `Your hint: ${item.job_prompt}`));
    if (item.job_status && !['queued', 'claimed'].includes(item.job_status)) {
      const again = button('Identify again', () => askAgainDialog(async prompt => {
        busy = true; message = 'Asking the agent to look again…'; render();
        try { await review.resubmit(prompt); message = 'Identification queued.'; onChange(review.item); } catch { message = 'Could not ask again. Check your connection or refresh and try again.'; }
        busy = false; render();
      }));
      again.dataset.identifyAgain = item.id; again.disabled = busy || !connected(); hero.append(again);
    }
    const dl = renderFields(item.fields);
    const lead = [];
    if (!edited() && result.status) { const n = result.confidence; const confidence = typeof n !== 'number' || n < 0 || n > 1 ? 'Not provided' : n < .5 ? 'Low' : n < .8 ? 'Moderate' : 'High'; lead.push(node('dt', '', 'AI confidence'), node('dd', '', confidence)); }
    if (item.kind && item.kind !== itemTitle({ name: item.name })) lead.push(node('dt', '', 'Kind'), node('dd', '', item.kind));
    dl.prepend(...lead);
    if (item.notes) dl.append(node('dt', '', 'Notes'), node('dd', '', item.notes));
    if (dl.childElementCount) hero.append(dl);
    const boxInfo = getBox?.();
    const boxRow = node('div', 'item-box');
    if (boxInfo) {
      const chip = node('span', 'box-chip'); chip.append(icon('box'), node('span', '', boxInfo.label));
      const out = iconButton('close', `Remove from ${boxInfo.label}`, 'cables-icon-button'); out.dataset.removeFromBox = item.id; out.disabled = !connected(); chip.append(out); boxRow.append(chip);
    } else {
      const add = button('Add to box', () => {}); add.dataset.open = 'move-item'; add.dataset.id = item.id; add.prepend(icon('box')); add.classList.add('cables-button--quiet'); boxRow.append(add);
    }
    hero.append(boxRow);
    stack.append(hero);
    photos?.mount(stack, { human: isHuman });
    // The click bubbles to the handler in main.js, which asks first and then deletes.
    const remove = button('Delete item', () => {}); remove.classList.add('cables-button--danger'); remove.dataset.deleteItem = item.id; remove.dataset.focus = `delete:${item.id}`;
    remove.disabled = busy || !connected(); stack.append(remove);
    if (message) { const p = node('p', 'cables-copy', message); p.setAttribute('role', 'status'); actions.append(p); }
    {
      // One row of outcomes. The one the agent suggests is marked with a spark; a confirmed outcome is filled.
      const grid = node('div', 'outcomes'); grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', 'Decision');
      for (const [label, value] of [['Keep', 'keep'], ['Sell', 'sell'], ['Donate', 'donate'], ['Recycle', 'recycle'], ['Discard', 'discard']]) {
        const b = node('button', 'outcome'); b.type = 'button'; b.append(icon(value), node('span', '', label));
        const suggestedHere = suggestion && result.recommendation === value;
        if (suggestedHere) { b.dataset.suggested = ''; const mark = node('span', 'outcome__spark'); mark.append(icon('spark')); b.append(mark); b.setAttribute('aria-label', `${label}, suggested by the AI`); }
        b.setAttribute('aria-pressed', String(item.status === 'confirmed' && item.disposition === value));
        b.addEventListener('click', () => write(value)); b.disabled = busy || !connected();
        grid.append(b);
      }
      if (review.canUndo) { const undo = button('Undo', () => write('undo')); undo.classList.add('cables-button--quiet'); undo.disabled = busy || !connected(); actions.append(grid, undo); }
      else actions.append(grid);
    }
    if (!connected()) actions.append(node('p', 'cables-muted', 'Connect to save changes'));
  }
  async function write(value) {
    busy = true; message = ''; render();
    try {
      if (value === 'undo') { await review.undo(); message = ''; heading.focus(); }
      else { await review.decide(value); message = ''; }
      onChange(review.item);
    } catch (error) { message = 'Could not save. Check your connection and try again.'; }
    busy = false; render();
  }
  render();
  return () => {
    if (mode === 'review') return false;
    if (mode === 'edit' && edit?.dirty && !confirm('Discard unsaved changes?')) return true;
    mode = 'review'; edit = null; render(); heading.focus(); return true;
  };
}
