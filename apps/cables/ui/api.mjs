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
 * @property {(baseUrl: string, token: string) => Promise<FlushReport>} flushOutbox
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
  return {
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
    flushOutbox: async (baseUrl, token) => invoke("flush_outbox", { baseUrl, token }),
    listItems: unavailable("listItems"),
    createItem: unavailable("createItem"),
    updateItem: unavailable("updateItem"),
    getIdentification: unavailable("getIdentification"),
    listBoxes: unavailable("listBoxes"),
    createBox: unavailable("createBox"),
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
