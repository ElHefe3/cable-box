// A visit owns the selected file so a failed upload can be retried with the same key.
export function createPhotoVisit(api, item, onUpdate) {
  const state = { item, file: null, busy: false, message: '' };
  async function load() {
    try { state.item = await api.loadItemPhotos(state.item.id); onUpdate(state.item); }
    catch { /* The item remains usable if photos cannot be loaded. */ }
    state.render?.();
  }
  async function upload() {
    if (!state.file || state.busy) return;
    state.busy = true;
    const warning = state.file.size > 12 * 1024 * 1024 ? 'Photo is over 12 MB; uploading the original. ' : '';
    state.message = `${warning}Uploading photo…`; state.render?.();
    try {
      await api.addItemPhoto(state.item.id, state.file);
      state.file = null;
      const items = await api.listItems();
      state.item = items.find(entry => entry.id === state.item.id) || state.item;
      state.message = `${warning}Photo added.${state.item.job_status === 'queued' ? ' Identification queued.' : ''}`;
      await load();
    } catch (error) { state.message = state.file ? `${warning}Could not add photo: ${error.message || error}. Try again.` : 'Photo added, but the item could not be refreshed. Refresh to see it.'; }
    state.busy = false; state.render?.();
  }
  function mount(container, { human = false } = {}) {
    const section = document.createElement('section'); section.className = 'cables-card photo-section';
    container.append(section);
    state.render = () => {
      section.replaceChildren();
      const title = document.createElement('h2'); title.className = 'cables-title'; title.textContent = 'Photos'; section.append(title);
      const strip = document.createElement('div'); strip.className = 'photo-strip';
      state.item.photos?.forEach((photo, index) => {
        if (!photo.url) return;
        const button = document.createElement('button'); button.type = 'button'; button.className = 'photo-thumb'; button.setAttribute('aria-label', `View photo ${index + 1}`);
        const img = document.createElement('img'); img.src = photo.url; img.alt = ''; button.append(img);
        button.addEventListener('click', () => {
          const dialog = document.createElement('dialog'); dialog.className = 'cables-sheet photo-dialog';
          const image = document.createElement('img'); image.className = 'photo'; image.src = photo.url; image.alt = `Cable photo ${index + 1}`;
          const close = document.createElement('button'); close.className = 'cables-button'; close.textContent = 'Close photo'; close.onclick = () => dialog.close();
          dialog.append(image, close); document.body.append(dialog); dialog.addEventListener('close', () => { dialog.remove(); button.focus(); }); dialog.showModal(); close.focus();
        }); strip.append(button);
      });
      section.append(strip);
      if (human) { const hint = document.createElement('p'); hint.className = 'cables-muted'; hint.textContent = 'The agent will look again'; section.append(hint); }
      const controls = document.createElement('div'); controls.className = 'cables-flow';
      for (const [label, capture] of [...(human ? [['Retake photo', true]] : []), ['Add another photo', true], ['Choose from gallery', false]]) {
        const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*'; input.hidden = true; if (capture) input.setAttribute('capture', 'environment');
        input.addEventListener('change', () => { if (input.files[0]) { state.file = input.files[0]; void upload(); } });
        const button = document.createElement('button'); button.type = 'button'; button.className = 'cables-button'; button.textContent = label; button.disabled = state.busy; button.onclick = () => input.click(); controls.append(button, input);
      }
      section.append(controls);
      const message = document.createElement('p'); message.setAttribute('role', 'status'); message.textContent = state.message; section.append(message);
      if (state.file && !state.busy) { const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'cables-button'; retry.textContent = 'Retry'; retry.onclick = upload; section.append(retry); }
    };
    state.render();
  }
  return { mount, load };
}
