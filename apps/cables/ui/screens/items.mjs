import { itemDisplayStatus } from '../api.mjs';

export function filterItems(items, outbox, { disposition = '', status = '', boxId = '' } = {}) {
  return items.filter(item => (!boxId || item.box_id === boxId) && (!disposition || item.disposition === disposition) &&
    (!status || itemDisplayStatus(item, outbox?.find(record => record.id === item.id)) === status));
}

export async function createItems(api) {
  let [items, outbox] = await Promise.all([api.listItems(), api.listOutbox()]);
  return {
    list({ disposition = '', status = '' } = {}) {
      return filterItems(items, outbox, { disposition, status });
    },
    async save(id, details) {
      const saved = await api.updateItem(id, details);
      items = items.map(item => item.id === id ? saved : item);
      return saved;
    },
  };
}
