import { renderFields, createFieldsEditor, itemTitle } from '../fields.mjs';
import { icon } from '../components/icons.mjs';

const node = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (label, action) => { const b = node('button', 'cables-button', label); b.type = 'button'; b.addEventListener('click', action); return b; };
const card = (title) => { const c = node('section', 'cables-card'); c.append(node('h2', 'cables-title', title)); return c; };

export function mountReview(review, main, actions, { offline, onChange, heading, photos }) {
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
    const item = review.item, top = card(itemTitle(item));
    top.append(node('p', 'cables-copy', `${item.status === 'confirmed' ? 'Reviewed' : 'Needs review'} · Disposition · ${item.disposition}`));
    if (item.photos?.[0]?.url) { const image = node('img', 'review-photo'); image.src = item.photos[0].url; image.alt = 'Illustrated item placeholder'; top.append(image, button('View photo', () => { mode = 'photo'; render(); })); }
    stack.append(top);
    const reason = result.needs_human_reason || result.reason;
    const failed = item.status === 'identification_failed';
    const panel = card(failed ? 'Identification failed' : isHuman ? (/connector/i.test(reason || '') ? 'Check the other connector' : 'Needs your check') : unknown() ? 'The AI couldn’t identify this item' : suggestion ? 'AI suggestion' : 'No suggestion');
    panel.append(node('p', 'cables-copy', failed ? `${item.job_error || 'The identification job did not finish.'} Retry identification or sort this item yourself.` : isHuman ? (reason || 'Check the photo and add any details you know') : unknown() ? 'Enter any details you know.' : edited() ? 'Details changed. Choose a disposition.' : suggestion ? result.reason : 'No reason was provided'));
    if (failed) { const retry = button(busy ? 'Retrying…' : 'Retry identification', async () => { busy = true; message = 'Retrying identification…'; render(); try { await review.retry(); message = 'Identification queued.'; onChange(review.item); } catch { message = 'Could not retry identification. Check your connection or refresh and try again.'; } busy = false; render(); }); retry.disabled = busy || !connected(); panel.append(retry); }
    if (isHuman || unknown()) panel.append(node('p', 'cables-muted', 'No suggestion')); stack.append(panel);
    photos?.mount(stack, { human: isHuman });
    const details = card(edited() ? 'Your identification' : 'AI identification');
    const dl = renderFields(item.fields);
    const lead = [];
    if (!edited()) { const n = result.confidence; const confidence = typeof n !== 'number' || n < 0 || n > 1 ? 'Not provided' : n < .5 ? 'Low' : n < .8 ? 'Moderate' : 'High'; lead.push(node('dt', '', 'AI identification confidence'), node('dd', '', confidence)); }
    lead.push(node('dt', '', 'Kind'), node('dd', '', item.kind || 'Unknown'));
    dl.prepend(...lead);
    if (item.notes) dl.append(node('dt', '', 'Notes'), node('dd', '', item.notes));
    details.append(dl, button(unknown() ? 'Enter details' : 'Edit details', startEdit));
    stack.append(details);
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
      const later = button(suggestion ? 'Not sure' : item.disposition === 'undecided' ? 'Leave undecided' : 'Finish review', () => write(null));
      later.classList.add('cables-button--quiet'); later.disabled = busy || !connected();
      if (review.canUndo) { const undo = button('Undo', () => write('undo')); undo.classList.add('cables-button--quiet'); undo.disabled = busy || !connected(); actions.append(grid, undo); }
      else actions.append(grid, later);
    }
    if (!connected()) actions.append(node('p', 'cables-muted', 'Connect to save changes'));
  }
  async function write(value) {
    busy = true; message = 'Saving decision…'; render();
    try {
      if (value === 'undo') { await review.undo(); message = 'Decision undone'; heading.focus(); }
      else { await review.decide(value); message = { keep: 'Marked to keep', sell: 'Marked to sell', donate: 'Marked to donate', recycle: 'Marked for recycling', discard: 'Marked to discard' }[value] ?? suggestionFor() ? `Suggestion rejected. Disposition is still ${review.item.disposition}.` : 'Review finished'; }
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
