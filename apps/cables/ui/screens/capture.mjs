export function createCaptureSession(api, { refresh, canUpload, makeUrl = file => URL.createObjectURL(file), changed = () => {} }) {
  const session = { photos: [], message: '', uploadMessage: '', saving: false, uploading: false, retryFiles: [] };
  let uploadTail = Promise.resolve();
  async function upload() {
    if (!canUpload()) return;
    session.uploading = true; session.uploadMessage = 'Uploading photos…'; changed();
    try {
      const report = await api.flushOutbox();
      session.uploadMessage = `${report.uploaded} uploaded · ${report.failed} failed · ${report.remaining} waiting`;
    } catch (error) { session.uploadMessage = `Could not upload photos: ${error.message ?? error}`; }
    finally { await refresh(); session.uploading = false; changed(); }
  }
  session.upload = () => { uploadTail = uploadTail.then(upload); return uploadTail; };
  session.select = async files => {
    if (session.saving) return;
    if (!files.length) { session.message = 'No photo returned. Try again or pick from gallery.'; changed(); return; }
    session.saving = true; session.retryFiles = []; let saved = 0; const messages = [];
    for (const file of files) {
      if (!file.type?.startsWith('image/')) { messages.push(`${file.name}: not an image.`); continue; }
      if (file.size > 12 * 1024 * 1024) messages.push(`${file.name} is over 12 MB; saving the original.`);
      session.message = [...messages, 'Saving photo…'].join(' '); changed();
      try {
        const record = await api.savePhoto(file);
        session.photos.unshift({ id: record.id, url: makeUrl(file), record }); saved++;
        session.message = [...messages, `Saved on this phone: ${saved} ${saved === 1 ? 'photo' : 'photos'}`].join(' '); changed();
        await refresh();
        void session.upload();
      } catch (error) { session.retryFiles.push(file); messages.push(`Couldn't save ${file.name}: ${error.message ?? error}`); }
    }
    session.message = [...messages, ...(saved ? [`Saved on this phone: ${saved} ${saved === 1 ? 'photo' : 'photos'}`] : [])].join(' ');
    session.saving = false; changed();
  };
  session.retry = () => session.select([...session.retryFiles]);
  return session;
}
