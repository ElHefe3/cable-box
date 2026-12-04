import { makeThumb } from "./thumbs.mjs";

/**
 * Provisional screen data. Replace these definitions here when the generated
 * contract types are available.
 * @typedef {"undecided" | "keep" | "sell" | "donate" | "recycle" | "discard"} Disposition
 * @typedef {"draft" | "identifying" | "needs_review" | "confirmed"} ItemStatus
 * @typedef {{id: string, url: string, thumb?: string}} Photo
 * @typedef {object} Item
 * @property {string} id
 * @property {Photo[]} photos
 * @property {string | null} [name]
 * @property {string | null} [notes]
 * @property {string | null} [kind] What the item is, from the AI or the owner.
 * @property {ItemField[]} [fields] The details to show, in order.
 * @property {ItemStatus} status
 * @property {Disposition} disposition
 * @property {string | null} [box_id]
 * @property {string} created_at ISO 8601 date and time.
 *
 * @typedef {object} ItemField
 * @property {string} key
 * @property {string} label
 * @property {"text" | "number" | "list"} [type]
 * @property {string | number | string[] | null} value
 * @property {string | null} [unit]
 * @property {"ai" | "owner"} [source]
 *
 * @typedef {object} IdentificationResult
 * @property {string} job_id
 * @property {"queued" | "claimed" | "done" | "failed" | "needs-human"} status
 * @property {string[]} connectors
 * @property {string | null} [length]
 * @property {string | null} [standard]
 * @property {string | null} [condition_notes]
 * @property {Disposition} recommendation
 * @property {string | null} [reason]
 * @property {number | null} [confidence] Between 0 and 1.
 * @property {boolean} [needs_human]
 *
 * @typedef {object} Box
 * @property {string} id
 * @property {string} label
 * @property {string | null} [description]
 * @property {string} code Stable short ID used by the label (ADR 0004).
 * @property {string[]} item_ids
 * @property {string} created_at ISO 8601 date and time.
 *
 * @typedef {object} OutboxPhoto
 * @property {string} id
 * @property {string} name
 * @property {string} content_type
 * @property {number} size
 * @property {string} sha256
 * @property {number} created_at Unix seconds, as returned by the Rust outbox.
 * @property {"queued" | "failed" | "uploaded"} state
 * @property {number} attempts
 * @property {string | null} last_error
 * @property {string | null} server_id
 * @property {boolean} [uploading] Transient browser-fixture display state.
 *
 * @typedef {{data_dir: string, outbox_count: number}} AppInfo
 * @typedef {{uploaded: number, failed: number, remaining: number}} FlushReport
 * @typedef {Pick<Item, "name" | "notes" | "kind" | "box_id"> & {fields?: ItemField[]}} NewItem
 * @typedef {Partial<NewItem & Pick<Item, "disposition" | "status">>} ItemChanges
 * @typedef {Pick<Box, "label" | "description">} NewBox
 *
 * @typedef {object} CableApi
 * @property {() => Promise<AppInfo>} appInfo
 * @property {(photo: Blob & {name?: string}) => Promise<OutboxPhoto>} savePhoto
 * @property {() => Promise<OutboxPhoto[]>} listOutbox
 * @property {(baseUrl?: string, token?: string) => Promise<FlushReport>} flushOutbox
 * @property {(baseUrl: string, code: string, name: string) => Promise<{paired: boolean, base_url: string}>} pair
 * @property {() => Promise<{paired: boolean, base_url: string | null}>} serverStatus
 * @property {() => Promise<void>} unpair
 * @property {() => Promise<Item[]>} listItems
 * @property {(item: NewItem) => Promise<Item>} createItem
 * @property {(id: string, changes: ItemChanges) => Promise<Item>} updateItem Pass null as box_id to remove membership.
 * @property {(id: string) => Promise<void>} deleteItem Deletes the item, its photos and its identification job on the server.
 * @property {() => Promise<{configured: boolean, auto: boolean}>} getIdentifyWebhook Whether the server can send the identification webhook and whether it does so for every new photo.
 * @property {(id: string, prompt?: string) => Promise<Item>} resubmitIdentification Puts a finished identification back in the queue, optionally with a hint (up to 500 characters) for the agent.
 * @property {(id: string) => Promise<{requested: boolean, throttled: boolean}>} identifyNow Sends the webhook so the agent starts now. The job stays queued.
 * @property {(auto: boolean) => Promise<{auto_identify: boolean}>} setAutoIdentify Turns automatic identification on or off on the server.
 * @property {(id: string) => Promise<void>} deleteBox Deletes the box. Its items stay and are no longer in a box.
 * @property {(itemId: string) => Promise<IdentificationResult | null>} getIdentification
 * @property {() => Promise<Box[]>} listBoxes
 * @property {(box: NewBox) => Promise<Box>} createBox
 */

export class NotImplementedError extends Error {
  constructor(operation) {
    super(`${operation} is not implemented in the Tauri core yet.`);
    this.name = "NotImplementedError";
    this.code = "NOT_IMPLEMENTED";
  }
}

/** Base64 for large photos without overflowing the call stack. */
export function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function unavailable(operation) {
  return async () => { throw new NotImplementedError(operation); };
}

/** @returns {CableApi} */
export function createTauriAdapter(invoke) {
  let serverItems = [];
  // One object URL per photo for the life of the app session. Refreshing the list must never revoke a URL a
  // screen is still showing, and a photo never changes, so it is fetched once.
  const photoUrls = new Map();
  const photoUrl = async (key, command, args) => {
    if (photoUrls.has(key)) return photoUrls.get(key);
    const photo = await invoke(command, args);
    const bytes = Uint8Array.from(atob(photo.data_base64), c => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: photo.content_type }));
    photoUrls.set(key, url); return url;
  };
  const forgetPhotos = (itemId) => { for (const [key, url] of photoUrls) if (key === itemId || key.startsWith(`${itemId}:`)) { URL.revokeObjectURL(url); photoUrls.delete(key); } const own = photoState.get(itemId); if (own?.thumb) URL.revokeObjectURL(own.thumb); photoState.delete(itemId); };
  // What the list shows for an item's first photo: the original at once, then a small copy that replaces it.
  // `previews` start with the file the person just took, so a new item has a picture before anything is uploaded.
  const photoState = new Map(), photoListeners = new Set(), thumbTried = new Set(), loading = new Map();
  const setPhoto = (id, patch) => { const next = { ...photoState.get(id), ...patch }; photoState.set(id, next); for (const listener of photoListeners) listener(id, next); };
  const makeSmall = async (id, blob) => {
    if (thumbTried.has(id)) return; thumbTried.add(id);
    const small = await makeThumb(blob); if (small) setPhoto(id, { thumb: URL.createObjectURL(small) });
  };
  let active = 0; const waiting = [];
  const slot = async () => { if (active >= 3) await new Promise(resolve => waiting.push(resolve)); active++; };
  const release = () => { active--; waiting.shift()?.(); };
  const loadPhoto = (id) => {
    if (photoState.get(id)?.thumb || (photoState.get(id)?.url && thumbTried.has(id))) return Promise.resolve();
    if (loading.has(id)) return loading.get(id);
    const job = (async () => {
      await slot();
      try {
        let state = photoState.get(id);
        if (!state?.url) { setPhoto(id, { url: await photoUrl(id, "fetch_photo", { itemId: id }) }); state = photoState.get(id); }
        if (!state.thumb) await makeSmall(id, await (await fetch(state.url)).blob());
      } catch { thumbTried.add(id); /* A missing photo does not hide the item. */ }
      finally { release(); loading.delete(id); }
    })();
    loading.set(id, job); return job;
  };
  let displayedItems = new Map();
  const attempts = new WeakMap();
  const mapItem = (item, photos = []) => ({ id: item.id, name: item.name, notes: item.notes,
    kind: item.kind ?? null, fields: item.fields ?? [], box_id: item.box_id, disposition: item.disposition,
    created_at: item.created_at, photos, status: item.status === "identification_failed" ? "identification_failed" : item.status === "confirmed" || (item.result && item.disposition && item.disposition !== "undecided") ? "confirmed" : ["queued", "claimed"].includes(item.job_status) ? "identifying" : item.result ? "needs_review" : !item.job_status && item.status === "draft" ? "draft" : "identifying",
    job_status: item.job_status ?? null, job_error: item.job_error ?? null, job_prompt: item.job_prompt ?? null,
    has_photo: (item.photo_count ?? 1) > 0 });
  const mapBox = ({ id, label, description, code, item_ids, created_at }) =>
    ({ id, label, description, code, item_ids, created_at });
  async function serverCall(args) {
    try { return await invoke("server_call", args); }
    catch (error) { throw new Error(typeof error === "string" ? error : error.message); }
  }
  return {
    async pair(baseUrl, code, name) {
      try {
        const value = await invoke("pair", { baseUrl: baseUrl.trim(), code: code.trim().toUpperCase(), name });
        return { paired: value.paired, base_url: value.base_url };
      } catch (error) { throw new Error(typeof error === "string" ? error : error.message); }
    },
    async serverStatus() {
      const value = await invoke("server_status");
      return { paired: value.paired, base_url: value.base_url ?? null };
    },
    async unpair() { await invoke("unpair"); serverItems = []; displayedItems.clear(); for (const url of photoUrls.values()) URL.revokeObjectURL(url); photoUrls.clear(); },
    appInfo: async () => invoke("app_info"),
    async listOutbox() {
      const records = await invoke("list_outbox");
      // Once a photo is uploaded its item has the server's id; it keeps the picture already on this phone.
      for (const record of records) if (record.server_id && photoState.has(record.id) && !photoState.has(record.server_id)) setPhoto(record.server_id, photoState.get(record.id));
      return records;
    },
    photoOf: (id) => photoState.get(id) ?? null,
    onPhoto(listener) { photoListeners.add(listener); return () => photoListeners.delete(listener); },
    /** Loads the original, then makes the small copy, for the items on screen. Three at a time. */
    ensurePhotos: (ids) => Promise.all(ids.map(loadPhoto)),
    // Tauri cannot send raw request bodies on Android (the WebView cannot read them), so the
    // photo travels as base64 text in a normal command. Verified on a real phone.
    async savePhoto(file) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const record = await invoke("save_photo", {
        name: file.name || "photo",
        contentType: file.type || "application/octet-stream",
        dataBase64: bytesToBase64(bytes),
      });
      // Show the original now; the small copy replaces it as soon as it is made.
      setPhoto(record.id, { url: URL.createObjectURL(file) });
      void makeSmall(record.id, file);
      return record;
    },
    async addItemPhoto(itemId, file) {
      let keys = attempts.get(file);
      if (!keys) { keys = new Map(); attempts.set(file, keys); }
      const idempotencyKey = keys.get(itemId) || crypto.randomUUID();
      keys.set(itemId, idempotencyKey);
      try {
        const dataBase64 = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
        const result = await invoke('add_item_photo', { itemId, idempotencyKey, contentType: file.type || 'application/octet-stream', dataBase64 });
        keys.delete(itemId);
        return result;
      } catch (error) { throw new Error(typeof error === 'string' ? error : error.message); }
    },
    async loadItemPhotos(itemId) {
      const source = serverItems.find(item => item.id === itemId);
      const item = displayedItems.get(itemId);
      if (!source || !item) throw new Error('Item not found.');
      if (!item.photos.some(photo => photo.id === itemId) && item.has_photo !== false) {
        try { const url = await photoUrl(itemId, "fetch_photo", { itemId }); setPhoto(itemId, { url }); item.photos = [{ id: itemId, url, thumb: photoState.get(itemId)?.thumb }, ...item.photos]; } catch { /* No photo yet. */ }
      }
      const existing = new Set(item.photos.map(photo => photo.id));
      const extras = await Promise.all((source.extra_photo_ids || []).filter(id => !existing.has(id)).map(async photoId => {
        try { return { id: photoId, url: await photoUrl(`${itemId}:${photoId}`, 'fetch_extra_photo', { itemId, photoId }) }; }
        catch { return null; }
      }));
      const updated = { ...item, photos: [...item.photos, ...extras.filter(Boolean)] };
      displayedItems.set(itemId, updated); return updated;
    },
    flushOutbox: async (baseUrl, token) => baseUrl === undefined ? invoke("flush_outbox") : invoke("flush_outbox", { baseUrl, token }),
    async listItems(filters = {}) {
      const params = new URLSearchParams();
      for (const [key, value] of [["q", filters.q], ["box_id", filters.boxId], ["disposition", filters.disposition], ["status", filters.status], ["limit", filters.limit]]) if (value) params.set(key, value);
      const response = params.size ? await serverCall({ method: "GET", path: `/items?${params}` }) : await invoke("fetch_items");
      const sources = [...response.items];
      // The server sends the newest 200 at a time; keep asking until it has no more (and stop if a server ignores offset).
      while (!params.size && response.items.length >= 200 && sources.length < 5000) {
        const more = (await serverCall({ method: "GET", path: `/items?limit=200&offset=${sources.length}` })).items.filter(item => !sources.some(own => own.id === item.id));
        if (!more.length) break; sources.push(...more); response.items = more;
      }
      serverItems = params.size ? [...serverItems.filter(old => !sources.some(item => item.id === old.id)), ...sources] : sources;
      // Photos load as items scroll into view (ensurePhotos), not all at once here.
      const items = sources.map((item) => {
        const state = photoState.get(item.id);
        return mapItem(item, state?.url || state?.thumb ? [{ id: item.id, url: state.url, thumb: state.thumb }] : []);
      });
      // Keep the extra photos already loaded for an item, so an open screen does not lose them.
      for (const item of items) { const before = displayedItems.get(item.id); if (before) item.photos = [...item.photos, ...before.photos.filter(photo => photo.id !== item.id && !item.photos.some(own => own.id === photo.id))]; }
      if (!params.size) displayedItems.clear();
      for (const item of items) displayedItems.set(item.id, item);
      return items;
    },
    // window.print does nothing in the Android WebView (decl-blr.65); PrintBridge.kt opens the system dialog.
    async printLabel(svg, layout) {
      const bridge = globalThis.AndroidPrint;
      if (!bridge?.isAvailable?.()) throw new NotImplementedError("printLabel");
      const size = layout === "sticker" ? "50mm 30mm" : "A4";
      const html = `<!doctype html><meta charset="utf-8"><style>@page{size:${size};margin:0}html,body{margin:0;background:#fff}svg{display:block}</style>${svg}`;
      if (!bridge.printHtml(html, "Box label", layout)) throw new NotImplementedError("printLabel");
      return { printed: true };
    },
    async saveLabel(svg, layout) {
      const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      const link = document.createElement("a"); link.href = url; link.download = `cables-label-${layout}.svg`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000); return { saved: true };
    },
    async createItem({ name, notes, kind, fields }) {
      const item = await serverCall({ method: "POST", path: "/items", body: { name, notes, kind, ...(fields?.length ? { fields } : {}) } });
      serverItems = [item, ...serverItems];
      const mapped = mapItem(item); displayedItems.set(item.id, mapped); return mapped;
    },
    async resubmitIdentification(id, prompt = "") {
      const text = String(prompt ?? "").trim();
      const item = await serverCall({ method: "POST", path: `/items/${id}/resubmit`, body: text ? { prompt: text } : {} });
      serverItems = [...serverItems.filter(entry => entry.id !== id), item];
      const mapped = mapItem(item, displayedItems.get(id)?.photos ?? []);
      displayedItems.set(id, mapped);
      return mapped;
    },
    async retryIdentification(id) {
      const item = await serverCall({ method: "POST", path: `/items/${id}/retry` });
      serverItems = [...serverItems.filter(entry => entry.id !== id), item];
      const mapped = mapItem(item, displayedItems.get(id)?.photos ?? []);
      displayedItems.set(id, mapped);
      return mapped;
    },
    async updateItem(id, changes) {
      const body = Object.fromEntries(["name", "notes", "kind", "fields", "disposition", "box_id"]
        .filter(field => Object.hasOwn(changes, field) && changes[field] !== undefined)
        .map(field => [field, changes[field]]));
      let item = serverItems.find(entry => entry.id === id);
      if (Object.keys(body).length) {
        item = await serverCall({ method: "PATCH", path: `/items/${id}`, body });
        serverItems = [...serverItems.filter(entry => entry.id !== id), item];
      }
      if (!item) throw new Error("Item not found.");
      const mapped = mapItem(item, displayedItems.get(id)?.photos ?? []);
      displayedItems.set(id, mapped);
      return mapped;
    },
    async getIdentifyWebhook() {
      const value = await serverCall({ method: "GET", path: "/capabilities" });
      return { configured: value.identify_webhook?.configured === true, auto: value.identify_webhook?.auto === true };
    },
    async identifyNow(id) { return serverCall({ method: "POST", path: `/items/${id}/identify` }); },
    async setAutoIdentify(auto) { return serverCall({ method: "PATCH", path: "/settings", body: { auto_identify: auto } }); },
    async deleteBox(id) {
      await serverCall({ method: "DELETE", path: `/boxes/${id}` });
      serverItems = serverItems.map(entry => entry.box_id === id ? { ...entry, box_id: null } : entry);
      for (const [itemId, item] of displayedItems) if (item.box_id === id) displayedItems.set(itemId, { ...item, box_id: null });
    },
    async deleteItem(id) {
      await serverCall({ method: "DELETE", path: `/items/${id}` });
      serverItems = serverItems.filter(entry => entry.id !== id);
      displayedItems.delete(id); forgetPhotos(id);
    },
    async getIdentification(itemId) {
      const result = serverItems.find(item => item.id === itemId)?.result;
      if (!result) return null;
      return { job_id: result.job_id, status: result.status === "needs_human" ? "needs-human" : "done",
        kind: result.kind ?? result.cable?.type ?? null,
        recommendation: result.recommendation?.action ?? "undecided", reason: result.needs_human_reason || result.recommendation?.reason || null,
        needs_human_reason: result.needs_human_reason ?? null,
        confidence: result.confidence ?? null, needs_human: result.needs_human ?? false };
    },
    async listBoxes({ q } = {}) { const params = new URLSearchParams(); if (q) params.set("q", q); return (await serverCall({ method: "GET", path: `/boxes${params.size ? `?${params}` : ""}` })).boxes.map(mapBox); },
    async createBox(box) { return mapBox(await serverCall({ method: "POST", path: "/boxes", body: box })); },
  };
}

/**
 * @param {OutboxPhoto} record
 * @returns {Item}
 */
export function itemFromOutbox(record) {
  return {
    id: record.id,
    created_at: new Date(record.created_at * 1000).toISOString(),
    photos: [],
    status: "draft",
    disposition: "undecided",
    outbox_only: true,
    has_photo: true,
  };
}

/**
 * @param {Item} item
 * @param {OutboxPhoto} [outbox]
 */
export function itemDisplayStatus(item, outbox) {
  if (outbox?.uploading) return "uploading";
  if (outbox && (outbox.state !== "uploaded" || item.status === "draft")) return outbox.state;
  // Uploaded, but no agent has picked the job up yet: say so instead of claiming it is being identified.
  if (item.status === "identifying" && item.job_status === "queued") return "job_queued";
  return item.status;
}
