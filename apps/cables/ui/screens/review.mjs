export async function createReview(api, item) {
  let saved = structuredClone(item), previous = null;
  const result = await api.getIdentification(item.id);
  return {
    result,
    get item() { return saved; },
    get canUndo() { return previous !== null; },
    async retry() { saved = await api.retryIdentification(saved.id); },
    async decide(disposition) {
      const before = structuredClone(saved);
      const changes = { status: 'confirmed' };
      if (disposition) changes.disposition = disposition;
      saved = await api.updateItem(saved.id, changes);
      previous = before;
    },
    async undo() {
      if (!previous) return;
      const latest = (await api.listItems()).find(({ id }) => id === saved.id);
      if (!latest || latest.status !== saved.status || latest.disposition !== saved.disposition) {
        previous = null;
        throw new Error('Item changed. Review the latest version');
      }
      saved = await api.updateItem(saved.id, { status: previous.status, disposition: previous.disposition });
      previous = null;
    },
    async saveDetails(details) {
      saved = await api.updateItem(saved.id, { manual_identification: details });
    },
  };
}
