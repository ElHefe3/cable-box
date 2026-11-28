const fields = [['cable_type', 'Cable type'], ['connectors', 'Connectors'], ['length', 'Visible length'], ['standard', 'Likely standard'], ['condition_notes', 'Condition notes']];
const node = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (label, action) => { const b = node('button', 'cables-button', label); b.type = 'button'; b.addEventListener('click', action); return b; };
const card = (title) => { const c = node('section', 'cables-card'); c.append(node('h2', 'cables-title', title)); return c; };
const fact = (value) => Array.isArray(value) ? value.join(' to ') || 'Unknown' : value || 'Unknown';

export function mountReview(review, main, actions, { offline, onChange, heading }) {
  let mode = 'review', message = '', busy = false, draft;
  const result = review.result || {};
  const isHuman = result.status === 'needs-human' || result.needs_human;
  const unknown = result.status === 'done' && !result.cable_type && !result.connectors?.length;
  const suggestionFor = () => !isHuman && !unknown && !review.item.manual_identification && ['keep', 'recycle'].includes(result.recommendation) && result.reason?.trim();
  const connected = () => !offline() && navigator.onLine;
  function render() {
    const manual = review.item.manual_identification;
    const suggestion = suggestionFor();
    main.replaceChildren(); actions.replaceChildren(); actions.hidden = false;
    const stack = node('div', 'stack'); main.append(stack);
    if (mode === 'photo') {
      const img = node('img', 'photo'); img.src = review.item.photos?.[0]?.url || ''; img.alt = 'Illustrated cable placeholder'; stack.append(img, button('Back to review', () => { mode = 'review'; render(); })); return;
    }
    if (mode === 'edit') {
      stack.append(node('p', 'cables-muted', `Disposition · ${review.item.disposition}`));
      for (const [key, label] of fields) {
        const wrap = node('div', 'cables-field'), input = node('input');
        input.id = `review-${key}`; input.value = draft[key] ?? ''; input.placeholder = 'Unknown';
        input.addEventListener('input', () => { draft[key] = input.value; });
        const l = node('label', '', label); l.htmlFor = input.id; wrap.append(l, input); stack.append(wrap);
      }
      const notes = node('div', 'cables-field'), input = node('textarea'); input.id = 'review-notes'; input.value = draft.notes ?? ''; input.addEventListener('input', () => { draft.notes = input.value; });
      const label = node('label', '', 'Notes'); label.htmlFor = input.id; notes.append(label, input); stack.append(notes);
      const save = button('Save details', async () => { busy = true; render(); try { await review.saveDetails({...draft}); mode = 'review'; message = 'Details saved'; onChange(review.item); } catch { message = 'Could not save details. Try again.'; } busy = false; render(); });
      save.disabled = busy || !connected(); actions.append(save, button('Cancel', () => { if (JSON.stringify(draft) !== initial && !confirm('Discard unsaved changes?')) return; mode = 'review'; render(); }));
      if (!connected()) stack.append(node('p', 'cables-muted', 'Connect to save changes'));
      if (message) stack.append(node('p', 'cables-copy', message)); return;
    }
    if (!connected()) stack.append(node('p', 'cables-muted', 'Offline · Connect to save changes'));
    const item = review.item, top = card(item.name || 'Unknown cable');
    top.append(node('p', 'cables-copy', `${item.status === 'confirmed' ? 'Reviewed' : 'Needs review'} · Disposition · ${item.disposition}`));
    if (item.photos?.[0]?.url) { const image = node('img', 'review-photo'); image.src = item.photos[0].url; image.alt = 'Illustrated cable placeholder'; top.append(image, button('View photo', () => { mode = 'photo'; render(); })); }
    stack.append(top);
    const reason = result.needs_human_reason || result.reason;
    const failed = item.status === 'identification_failed';
    const panel = card(failed ? 'Identification failed' : isHuman ? (/connector/i.test(reason || '') ? 'Check the other connector' : 'Needs your check') : unknown ? 'The AI couldn’t identify this cable' : suggestion ? `Suggested: ${result.recommendation}` : 'No suggestion');
    panel.append(node('p', 'cables-copy', failed ? `${item.job_error || 'The identification job did not finish.'} Retry identification or sort this cable yourself.` : isHuman ? (reason || 'Check the photo and add any details you know') : unknown ? 'Enter any details you know.' : manual ? 'Details changed. Choose a disposition.' : suggestion ? result.reason : 'No reason was provided'));
    if (failed) { const retry = button(busy ? 'Retrying…' : 'Retry identification', async () => { busy = true; message = 'Retrying identification…'; render(); try { await review.retry(); message = 'Identification queued.'; onChange(review.item); } catch { message = 'Could not retry identification. Check your connection or refresh and try again.'; } busy = false; render(); }); retry.disabled = busy || !connected(); panel.append(retry); }
    if (isHuman) { const retake = button('Retake photo', () => {}); retake.dataset.open = 'capture'; panel.append(retake); }
    if (isHuman || unknown) panel.append(node('p', 'cables-muted', 'No suggestion')); stack.append(panel);
    const details = card(manual ? 'Your identification' : 'AI identification');
    const dl = node('dl', 'review-facts');
    if (!manual) { const n = result.confidence; const confidence = typeof n !== 'number' || n < 0 || n > 1 ? 'Not provided' : n < .5 ? 'Low' : n < .8 ? 'Moderate' : 'High'; const dt = node('dt', '', 'AI identification confidence'), dd = node('dd', '', confidence); dl.append(dt, dd); }
    for (const [key, label] of fields) dl.append(node('dt', '', label), node('dd', '', fact((manual || result)[key])));
    if (manual?.notes) dl.append(node('dt', '', 'Notes'), node('dd', '', manual.notes));
    details.append(dl, button(unknown ? 'Enter details' : 'Edit details', () => { draft = Object.fromEntries(fields.map(([key]) => [key, (manual || result)[key] instanceof Array ? (manual || result)[key].join(' to ') : (manual || result)[key] || ''])); draft.notes = manual?.notes || ''; initial = JSON.stringify(draft); mode = 'edit'; render(); }));
    if (manual) { details.append(node('p', 'cables-muted', 'Saved on this phone only')); const original = node('details'); original.append(node('summary', 'cables-button', 'Original AI result')); for (const [key, label] of fields) original.append(node('p', 'cables-copy', `${label}: ${fact(result[key])}`)); details.append(original); }
    stack.append(details);
    if (message) { const p = node('p', 'cables-copy', message); p.setAttribute('role', 'status'); actions.append(p); }
    if (review.canUndo) { const undo = button('Undo', () => write('undo')); undo.disabled = busy || !connected(); actions.append(undo); }
    else {
      for (const [label, value] of [['Keep', 'keep'], ['Recycle', 'recycle'], [suggestion ? 'Reject suggestion' : item.disposition === 'undecided' ? 'Leave undecided' : 'Finish review', null]]) { const b = button(label, () => write(value)); b.disabled = busy || !connected(); actions.append(b); }
    }
    if (!connected()) actions.append(node('p', 'cables-muted', 'Connect to save changes'));
  }
  let initial = '';
  async function write(value) {
    busy = true; message = 'Saving decision…'; render();
    try {
      if (value === 'undo') { await review.undo(); message = 'Decision undone'; heading.focus(); }
      else { await review.decide(value); message = value === 'keep' ? 'Marked to keep' : value === 'recycle' ? 'Marked for recycling' : suggestionFor() ? `Suggestion rejected. Disposition is still ${review.item.disposition}.` : 'Review finished'; }
      onChange(review.item);
    } catch (error) { message = 'Could not save. Check your connection and try again.'; }
    busy = false; render();
  }
  render();
  return () => {
    if (mode === 'review') return false;
    if (mode === 'edit' && JSON.stringify(draft) !== initial && !confirm('Discard unsaved changes?')) return true;
    mode = 'review'; render(); heading.focus(); return true;
  };
}
