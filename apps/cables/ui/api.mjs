/**
 * Provisional screen data. Replace these definitions here when the generated
 * contract types are available.
 * @typedef {"undecided" | "keep" | "recycle"} Disposition
 * @typedef {"draft" | "identifying" | "needs_review" | "confirmed"} ItemStatus
 * @typedef {{id: string, url: string}} Photo
 * @typedef {object} Item
 * @property {string} id
 * @property {Photo[]} photos
 * @property {string | null} [name]
 * @property {string | null} [notes]
 * @property {string | null} [cable_type]
 * @property {ItemStatus} status
 * @property {Disposition} disposition
 * @property {object | null} [manual_identification] Provisional user-entered review facts.
 * @property {string | null} [box_id]
 * @property {string} created_at ISO 8601 date and time.
 *
 * @typedef {object} IdentificationResult
 * @property {string} job_id
 * @property {"queued" | "claimed" | "done" | "failed" | "needs-human"} status
 * @property {string | null} [cable_type]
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
 * @typedef {Pick<Item, "name" | "notes" | "cable_type" | "box_id">} NewItem
 * @typedef {Partial<NewItem & Pick<Item, "disposition" | "status" | "manual_identification">>} ItemChanges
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
  let photoUrls = [];
  const localDetails = new Map();
  let displayedItems = new Map();
  const mapItem = (item, photos = []) => ({ id: item.id, name: item.name, notes: item.notes,
    cable_type: item.cable_type, box_id: item.box_id, disposition: item.disposition,
    created_at: item.created_at, photos, status: item.status === "identification_failed" ? "identification_failed" : item.result ? "needs_review" : "identifying",
    job_status: item.job_status ?? null, job_error: item.job_error ?? null,
    ...(localDetails.has(item.id) ? { manual_identification: structuredClone(localDetails.get(item.id)) } : {}) });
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
    async unpair() { await invoke("unpair"); serverItems = []; displayedItems.clear(); localDetails.clear(); },
    appInfo: async () => invoke("app_info"),
    listOutbox: async () => invoke("list_outbox"),
    // Tauri cannot send raw request bodies on Android (the WebView cannot read them), so the
    // photo travels as base64 text in a normal command. Verified on a real phone.
    async savePhoto(file) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      return invoke("save_photo", {
        name: file.name || "photo",
        contentType: file.type || "application/octet-stream",
        dataBase64: bytesToBase64(bytes),
      });
    },
    flushOutbox: async (baseUrl, token) => baseUrl === undefined ? invoke("flush_outbox") : invoke("flush_outbox", { baseUrl, token }),
    async listItems() {
      const response = await invoke("fetch_items");
      serverItems = response.items;
      const oldUrls = photoUrls; photoUrls = [];
      const items = await Promise.all(serverItems.map(async (item) => {
        let photos = [];
        try {
          const photo = await invoke("fetch_photo", { itemId: item.id });
          const bytes = Uint8Array.from(atob(photo.data_base64), c => c.charCodeAt(0));
          const url = URL.createObjectURL(new Blob([bytes], { type: photo.content_type }));
          photoUrls.push(url); photos = [{ id: item.id, url }];
        } catch { /* Missing photos do not hide inventory. */ }
        return mapItem(item, photos);
      }));
      for (const url of oldUrls) URL.revokeObjectURL(url);
      displayedItems = new Map(items.map(item => [item.id, item]));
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
    createItem: unavailable("createItem"),
    async retryIdentification(id) {
      const item = await serverCall({ method: "POST", path: `/items/${id}/retry` });
      serverItems = [...serverItems.filter(entry => entry.id !== id), item];
      const mapped = mapItem(item, displayedItems.get(id)?.photos ?? []);
      displayedItems.set(id, mapped);
      return mapped;
    },
    async updateItem(id, changes) {
      const body = Object.fromEntries(["name", "notes", "cable_type", "disposition", "box_id"]
        .filter(field => Object.hasOwn(changes, field) && changes[field] !== undefined)
        .map(field => [field, changes[field]]));
      let item = serverItems.find(entry => entry.id === id);
      if (Object.keys(body).length) {
        item = await serverCall({ method: "PATCH", path: `/items/${id}`, body });
        serverItems = [...serverItems.filter(entry => entry.id !== id), item];
      }
      if (!item) throw new Error("Item not found.");
      // The server has no manual identification field; keep it only in this session.
      if (Object.hasOwn(changes, "manual_identification")) localDetails.set(id, structuredClone(changes.manual_identification));
      const mapped = mapItem(item, displayedItems.get(id)?.photos ?? []);
      displayedItems.set(id, mapped);
      return mapped;
    },
    async getIdentification(itemId) {
      const result = serverItems.find(item => item.id === itemId)?.result;
      if (!result) return null;
      return { job_id: result.job_id, status: result.status === "needs_human" ? "needs-human" : "done",
        cable_type: result.cable?.type ?? null, connectors: result.cable?.connectors ?? [],
        length: result.cable?.visible_length_cm == null ? null : `${result.cable.visible_length_cm} cm`,
        standard: result.cable?.likely_standard ?? null, condition_notes: result.cable?.condition_notes ?? null,
        recommendation: result.recommendation?.action ?? "undecided", reason: result.needs_human_reason || result.recommendation?.reason || null,
        needs_human_reason: result.needs_human_reason ?? null,
        confidence: result.confidence ?? null, needs_human: result.needs_human ?? false };
    },
    async listBoxes() { return (await serverCall({ method: "GET", path: "/boxes" })).boxes.map(mapBox); },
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
  };
}

/**
 * @param {Item} item
 * @param {OutboxPhoto} [outbox]
 */
export function itemDisplayStatus(item, outbox) {
  if (outbox?.uploading) return "uploading";
  if (outbox && (outbox.state !== "uploaded" || item.status === "draft")) return outbox.state;
  return item.status;
}
