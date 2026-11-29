import { icon } from '../components/icons.mjs';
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
          const image = document.createElement('img'); image.className = 'photo'; image.src = photo.url; image.alt = `Photo ${index + 1}`;
          const close = document.createElement('button'); close.className = 'cables-button'; close.textContent = 'Close photo'; close.onclick = () => dialog.close();
          dialog.append(image, close); document.body.append(dialog); dialog.addEventListener('close', () => { dialog.remove(); button.focus(); }); dialog.showModal(); close.focus();
        }); strip.append(button);
      });
      // One dashed tile with a plus: the phone's own picker offers the camera and the gallery.
      const picker = document.createElement('input'); picker.type = 'file'; picker.accept = 'image/*'; picker.hidden = true;
      picker.addEventListener('change', () => { if (picker.files[0]) { state.file = picker.files[0]; void upload(); } });
      const add = document.createElement('button'); add.type = 'button'; add.className = 'photo-add'; add.setAttribute('aria-label', human ? 'Retake or add a photo' : 'Add a photo'); add.disabled = state.busy;
      add.append(icon('plus')); add.onclick = () => picker.click();
      strip.append(add, picker);
      section.append(strip);
      if (human) { const hint = document.createElement('p'); hint.className = 'cables-muted'; hint.textContent = 'The agent will look again'; section.append(hint); }
      if (state.message) { const message = document.createElement('p'); message.setAttribute('role', 'status'); message.className = 'cables-muted'; message.textContent = state.message; section.append(message); }
      if (state.file && !state.busy) { const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'cables-button'; retry.textContent = 'Retry'; retry.onclick = upload; section.append(retry); }
    };
    state.render();
  }
  return { mount, load };
}
